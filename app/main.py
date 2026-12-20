from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.database import Base, engine
from app import models
from app.routes import router


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)

    yield

    engine.dispose()


app = FastAPI(
    title="HealthTrack",
    description="Patient Symptom Tracking API",
    version="1.0.0",
    lifespan=lifespan,
)


app.include_router(router)


@app.get("/")
def root():
    return {"message": "HealthTrack API is running"}
