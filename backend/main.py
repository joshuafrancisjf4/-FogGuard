
import os
import json
import uuid
from datetime import datetime, timezone
from typing import Literal

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from psycopg.types.json import Jsonb

from database import get_connection
from fog_risk import calculate_fog_risk


app = FastAPI(
    title="FogGuard API",
    description="Backend API for fog-risk monitoring, route safety awareness, alerts and report storage.",
    version="1.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# AWS S3 configuration.
# Credentials are provided automatically by the EC2 IAM role.
S3_BUCKET = os.environ["S3_BUCKET"]
AWS_REGION = os.getenv("AWS_REGION", "ap-south-1")

s3_client = boto3.client(
    "s3",
    region_name=AWS_REGION,
)


# -----------------------------
# REQUEST MODELS
# -----------------------------

class WeatherInput(BaseModel):
    temperature: float | None = None
    humidity: float | None = Field(default=None, ge=0, le=100)
    dew_point: float | None = None
    wind_speed: float | None = Field(default=None, ge=0)
    visibility: float | None = Field(default=None, ge=0)
    weather_code: int | None = None


class WeatherBatchInput(BaseModel):
    items: list[WeatherInput] = Field(min_length=1, max_length=100)


class AlertItem(BaseModel):
    severity: Literal["WARNING", "MODERATE", "HIGH", "CRITICAL"]
    title: str = Field(min_length=1, max_length=200)
    message: str = Field(min_length=1)
    checkpoint: str = Field(min_length=1, max_length=200)
    risk_score: int | None = Field(default=None, ge=0, le=100)
    alert_type: str = "route_checkpoint"
    travel_advisory: str | None = Field(default=None, max_length=100)
    metadata: dict = Field(default_factory=dict)


class AlertSyncInput(BaseModel):
    origin: str = Field(min_length=1, max_length=150)
    destination: str = Field(min_length=1, max_length=150)
    alerts: list[AlertItem] = Field(max_length=100)


class ReportInput(BaseModel):
    report_type: Literal["journey", "assessment"]
    title: str = Field(min_length=1, max_length=200)
    data: dict


# -----------------------------
# BASIC API ROUTES
# -----------------------------

@app.get("/")
def home():
    return {
        "message": "Welcome to FogGuard API!",
        "status": "running",
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": "FogGuard Backend",
    }


# -----------------------------
# FOG RISK ASSESSMENT
# -----------------------------

@app.post("/api/fog-risk")
def fog_risk_api(weather: WeatherInput):
    weather_data = weather.model_dump()
    result = calculate_fog_risk(weather_data)

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO fog_assessments
                    (weather_input, risk_result)
                VALUES (%s, %s)
                RETURNING id, created_at
                """,
                (Jsonb(weather_data), Jsonb(result)),
            )
            saved = cur.fetchone()

    return {
        **result,
        "assessment_id": saved["id"],
        "saved_at": saved["created_at"],
    }


@app.post("/api/fog-risk/batch")
def fog_risk_batch_api(batch: WeatherBatchInput):
    results = []

    with get_connection() as conn:
        with conn.cursor() as cur:
            for item in batch.items:
                weather_data = item.model_dump()
                result = calculate_fog_risk(weather_data)

                cur.execute(
                    """
                    INSERT INTO fog_assessments
                        (weather_input, risk_result)
                    VALUES (%s, %s)
                    RETURNING id, created_at
                    """,
                    (Jsonb(weather_data), Jsonb(result)),
                )

                saved = cur.fetchone()

                results.append({
                    **result,
                    "assessment_id": saved["id"],
                    "saved_at": saved["created_at"],
                })

    return {"results": results}


@app.get("/api/assessments")
def get_assessment_history(
    limit: int = Query(default=20, ge=1, le=100)
):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, created_at, weather_input, risk_result
                FROM fog_assessments
                ORDER BY created_at DESC
                LIMIT %s
                """,
                (limit,),
            )
            records = cur.fetchall()

    return {
        "count": len(records),
        "assessments": records,
    }


# -----------------------------
# ALERT NOTIFICATION SYSTEM
# -----------------------------

@app.post("/api/alerts/sync")
def sync_route_alerts(payload: AlertSyncInput):
    saved_alerts = []
    created_count = 0

    with get_connection() as conn:
        with conn.cursor() as cur:
            for alert in payload.alerts:
                data = alert.model_dump()

                # Avoid creating duplicate route alerts
                # during a 30-minute monitoring window.
                cur.execute(
                    """
                    SELECT id, created_at, is_read
                    FROM fog_alerts
                    WHERE origin = %s
                      AND destination = %s
                      AND checkpoint = %s
                      AND severity = %s
                      AND created_at >= NOW() - INTERVAL '30 minutes'
                    ORDER BY created_at DESC
                    LIMIT 1
                    """,
                    (
                        payload.origin,
                        payload.destination,
                        data["checkpoint"],
                        data["severity"],
                    ),
                )

                existing = cur.fetchone()

                if existing:
                    saved_alerts.append({
                        "id": existing["id"],
                        "created_at": existing["created_at"],
                        "is_read": existing["is_read"],
                        "created_now": False,
                        "checkpoint": data["checkpoint"],
                        "severity": data["severity"],
                        "title": data["title"],
                        "message": data["message"],
                    })
                    continue

                cur.execute(
                    """
                    INSERT INTO fog_alerts (
                        alert_type,
                        severity,
                        title,
                        message,
                        origin,
                        destination,
                        checkpoint,
                        risk_score,
                        travel_advisory,
                        metadata
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING id, created_at, is_read
                    """,
                    (
                        data["alert_type"],
                        data["severity"],
                        data["title"],
                        data["message"],
                        payload.origin,
                        payload.destination,
                        data["checkpoint"],
                        data["risk_score"],
                        data["travel_advisory"],
                        Jsonb(data["metadata"]),
                    ),
                )

                saved = cur.fetchone()
                created_count += 1

                saved_alerts.append({
                    "id": saved["id"],
                    "created_at": saved["created_at"],
                    "is_read": saved["is_read"],
                    "created_now": True,
                    "checkpoint": data["checkpoint"],
                    "severity": data["severity"],
                    "title": data["title"],
                    "message": data["message"],
                })

    return {
        "created_count": created_count,
        "total_processed": len(saved_alerts),
        "alerts": saved_alerts,
    }


@app.get("/api/alerts")
def get_alerts(
    limit: int = Query(default=50, ge=1, le=100),
    unread_only: bool = False,
):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, created_at, alert_type, severity,
                       title, message, origin, destination,
                       checkpoint, risk_score, travel_advisory,
                       is_read, metadata
                FROM fog_alerts
                WHERE (%s = FALSE OR is_read = FALSE)
                ORDER BY created_at DESC
                LIMIT %s
                """,
                (unread_only, limit),
            )
            records = cur.fetchall()

            cur.execute(
                """
                SELECT COUNT(*) AS unread_count
                FROM fog_alerts
                WHERE is_read = FALSE
                """
            )
            unread_count = cur.fetchone()["unread_count"]

    return {
        "count": len(records),
        "unread_count": unread_count,
        "alerts": records,
    }


@app.patch("/api/alerts/{alert_id}/read")
def mark_alert_read(alert_id: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE fog_alerts
                SET is_read = TRUE
                WHERE id = %s
                RETURNING id, is_read
                """,
                (alert_id,),
            )
            alert = cur.fetchone()

    if not alert:
        raise HTTPException(
            status_code=404,
            detail="Alert not found",
        )

    return {
        "message": "Alert marked as read",
        "alert": alert,
    }


# -----------------------------
# S3 REPORT STORAGE
# -----------------------------

@app.post("/api/reports")
def upload_report(report: ReportInput):
    timestamp = datetime.now(timezone.utc)

    filename = (
        f"{timestamp.strftime('%Y%m%d-%H%M%S')}-"
        f"{uuid.uuid4().hex[:8]}.json"
    )

    s3_key = f"reports/{report.report_type}/{filename}"

    report_document = {
        "title": report.title,
        "report_type": report.report_type,
        "generated_at": timestamp.isoformat(),
        "data": report.data,
    }

    try:
        s3_client.put_object(
            Bucket=S3_BUCKET,
            Key=s3_key,
            Body=json.dumps(
                report_document,
                default=str
            ).encode("utf-8"),
            ContentType="application/json",
        )

    except (ClientError, BotoCoreError):
        raise HTTPException(
            status_code=502,
            detail="Could not store the report in S3. Check the EC2 IAM role and S3 configuration.",
        )

    return {
        "message": "Report stored successfully",
        "report_type": report.report_type,
        "s3_key": s3_key,
        "bucket": S3_BUCKET,
    }
