# FogGuard 🌫️
### See the Risk Before the Road Disappears

FogGuard is a cloud-powered fog monitoring and road-risk awareness platform designed to help travellers make more informed journey decisions using weather conditions, route checkpoints and explainable fog-risk assessments.

## 🚨 Problem Statement

Fog and poor visibility can make road travel dangerous, particularly on highways and hill routes. Travellers may not have enough information about changing weather conditions along their entire journey before deciding to travel.

FogGuard addresses this problem by providing weather-based risk assessments at multiple points along a selected route.

## 💡 Our Solution

FogGuard allows users to:

- Check current weather conditions for a location.
- Select an origin and destination and view the route on an interactive map.
- Analyse weather and estimated fog risk at route checkpoints.
- Understand why a particular risk score was generated.
- Receive an overall journey advisory based on checkpoint risk levels.
- Explore a simulated journey with changing checkpoint conditions.
- View AI-assisted fog insights and practical travel precautions.
- Access saved in-app alerts and notification history.
- Store assessment and journey report data in the cloud.

## ✨ Key Features

### 1. Live Weather Dashboard
Displays weather conditions and fog-risk assessments for selected locations.

### 2. Interactive Weather Map
Allows users to select origin and destination, view the route and inspect checkpoint weather information.

### 3. Fog Risk Assessment
Calculates an illustrative risk score from 0–100 using available weather information and displays the corresponding risk level.

### 4. Journey Simulator
Simulates travel between route checkpoints and displays changing weather and risk information throughout the journey.

### 5. AI Fog Insights
Provides understandable explanations of weather conditions, risk factors and precautions.

### 6. Route Monitor
Displays route-level risk information and checkpoint conditions.

### 7. Alert Centre
Maintains persistent in-app alerts, including severity, timestamps and read/unread status.

### 8. Cloud Report Storage
Stores generated JSON assessment and journey reports in Amazon S3.

## ☁️ AWS Cloud Architecture

FogGuard uses the following AWS services:

| AWS Service | Purpose |
|---|---|
| Amazon EC2 | Hosts the frontend and FastAPI backend |
| Amazon RDS (PostgreSQL) | Stores weather assessments and alert history |
| Amazon S3 | Stores generated report files |
| AWS IAM | Provides controlled permissions to the EC2 instance |
| Amazon CloudWatch | Collects server logs and CPU/memory metrics |
| Nginx | Serves the frontend and reverse-proxies backend API requests |

The EC2 instance uses an IAM role to access the private S3 bucket without embedding AWS access keys in the application.

## 🛠️ Technology Stack

**Frontend**
- React
- Vite
- JavaScript
- CSS
- Leaflet and React Leaflet
- Lucide React

**Backend**
- Python
- FastAPI
- Pydantic
- Psycopg

**External Data and Services**
- Open-Meteo Weather API
- OSRM Routing API
- OpenStreetMap

**Database and Cloud**
- PostgreSQL
- AWS EC2
- AWS RDS
- AWS S3
- AWS IAM
- AWS CloudWatch
- Nginx

## 🏗️ Project Structure

```text
FogGuard/
├── backend/
│   ├── main.py
│   ├── database.py
│   ├── fog_risk.py
│   └── requirements.txt
│
└── frontend/
    ├── src/
    │   ├── components/
    │   ├── pages/
    │   ├── services/
    │   └── utils/
    ├── package.json
    └── index.html
```

## 🚀 Running Locally

### Prerequisites
- Python 3
- Node.js and npm
- PostgreSQL database

### 1. Clone the repository

```bash
git clone https://github.com/joshuafrancisjf4/-FogGuard.git
cd -FogGuard
```

### 2. Start the backend

```bash
cd backend
python -m venv venv
```

Activate the environment:

**Windows**
```bash
venv\Scripts\activate
```

**Linux/macOS**
```bash
source venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Configure the required database and AWS environment variables in your local environment. Never commit passwords, credentials or `.env` files.

Start the API:

```bash
uvicorn main:app --reload
```

Backend API documentation:

`http://127.0.0.1:8000/docs`

### 3. Start the frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the local Vite URL displayed in the terminal.

## 🔐 Security

- Database credentials are kept outside the source code.
- S3 bucket access is private.
- EC2 accesses AWS resources through an IAM role.
- PostgreSQL connections use SSL.
- Public access to the database is disabled.

## ⚠️ Important Limitations

FogGuard is a prototype decision-support and awareness platform, not a certified road-safety or weather-warning system.

- Weather information is obtained from external weather services and may not represent exact roadside conditions.
- Route checkpoints are sampled locations, not physical weather stations.
- Fog-risk scores are based on illustrative heuristic thresholds and are not a validated prediction model.
- Missing weather information can limit the reliability of an assessment.
- Journey simulation demonstrates changing conditions and is not a live vehicle-tracking service.
- Travel advisories are informational and do not guarantee that a route is safe.

Travellers should always check official weather and road advisories and avoid interacting with the application while driving.

## 🔮 Future Scope

- Official weather-warning integrations.
- More detailed visibility and road-condition data.
- Improved risk-model validation.
- Email and mobile push notifications.
- Downloadable PDF journey reports.
- Additional route and historical-weather analysis.

## 👨‍💻 Project

**Project Name:** FogGuard  
**Hackathon:** Winter Hacks 2026  
**Organized by:** WeMakeDevs

**GitHub Repository:** https://github.com/joshuafrancisjf4/-FogGuard

**Live Demo:** https://fogguard-winter2026.duckdns.org


---

*FogGuard — See the Risk Before the Road Disappears.*

