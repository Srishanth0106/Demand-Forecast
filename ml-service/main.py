from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException
from dotenv import load_dotenv

from schemas.forecast_schemas import ForecastRequest, ForecastResponse
from services.forecasting import ForecastingService

load_dotenv()

ml_state = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Load the saved .pkl pipeline once on startup
    ml_state["service"] = ForecastingService()
    yield
    ml_state.clear()


app = FastAPI(title="ForecastIQ ML Service", version="1.0.0", lifespan=lifespan)


@app.get("/health")
def health():
    svc: ForecastingService | None = ml_state.get("service")
    if svc is None:
        raise HTTPException(status_code=503, detail="ML model not loaded")
    return {
        "status": "ok",
        "model_version": svc.model_version,
        "features_expected": len(svc.feature_names),
    }


@app.post("/predict", response_model=ForecastResponse)
def predict(payload: ForecastRequest):
    svc: ForecastingService | None = ml_state.get("service")
    if svc is None:
        raise HTTPException(status_code=503, detail="ML model not loaded")
    try:
        return svc.predict_recursive(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Forecasting error: {exc}") from exc
