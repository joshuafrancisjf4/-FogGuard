
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from fog_risk import calculate_fog_risk

app = FastAPI(
    title="FogGuard API",
    description="Backend API for fog-risk monitoring and route safety awareness.",
    version="1.0.0",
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


class WeatherInput(BaseModel):
    temperature: float | None = None
    humidity: float | None = Field(default=None, ge=0, le=100)
    dew_point: float | None = None
    wind_speed: float | None = Field(default=None, ge=0)
    visibility: float | None = Field(default=None, ge=0)
    weather_code: int | None = None


class WeatherBatchInput(BaseModel):
    items: list[WeatherInput] = Field(min_length=1, max_length=100)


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


@app.post("/api/fog-risk")
def fog_risk_api(weather: WeatherInput):
    return calculate_fog_risk(weather.model_dump())


@app.post("/api/fog-risk/batch")
def fog_risk_batch_api(batch: WeatherBatchInput):
    return {
        "results": [
            calculate_fog_risk(item.model_dump())
            for item in batch.items
        ]
    }
