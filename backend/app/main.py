from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from sqlalchemy import text
from passlib.context import CryptContext
from jose import jwt
from datetime import datetime, timedelta, timezone
from typing import List

from .database import engine, Base, get_db
from .config import settings
from . import models, schemas

# Buat tabel otomatis di PostgreSQL saat startup
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Terra Agri Hub API",
    description="Backend WebGIS Operasional Perkebunan (PostGIS + COG)",
    version="0.2.0"
)

# Izinkan akses dari Frontend Vite (localhost:5173) maupun perangkat lapangan di LAN
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def create_access_token(data: dict):
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)

@app.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    postgis_ver = db.execute(text("SELECT PostGIS_Version();")).scalar()
    return {
        "status": "ok",
        "database": "connected",
        "postgis_version": postgis_ver
    }

# --- Endpoint Akun & Autentikasi ---
@app.post("/api/auth/register", response_model=schemas.UserOut, status_code=201)
def register_user(user: schemas.UserCreate, db: Session = Depends(get_db)):
    existing = db.query(models.User).filter(models.User.username == user.username).first()
    if existing:
        raise HTTPException(status_code=400, detail="Username sudah terdaftar")
    hashed = pwd_context.hash(user.password)
    db_user = models.User(
        username=user.username,
        full_name=user.full_name,
        hashed_password=hashed,
        role=user.role
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

@app.post("/api/auth/login", response_model=schemas.Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.username == form_data.username).first()
    if not user or not pwd_context.verify(form_data.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Username atau password salah")
    token = create_access_token({"sub": user.username, "role": user.role})
    return {"access_token": token, "token_type": "bearer"}

# --- Endpoint Hierarki Kebun: Estate -> Divisi -> Blok ---
@app.post("/api/estates", response_model=schemas.EstateOut, status_code=201)
def create_estate(estate: schemas.EstateCreate, db: Session = Depends(get_db)):
    db_estate = models.Estate(**estate.model_dump())
    db.add(db_estate)
    db.commit()
    db.refresh(db_estate)
    return db_estate

@app.get("/api/estates", response_model=List[schemas.EstateOut])
def list_estates(db: Session = Depends(get_db)):
    return db.query(models.Estate).all()

@app.post("/api/divisi", response_model=schemas.DivisiOut, status_code=201)
def create_divisi(divisi: schemas.DivisiCreate, db: Session = Depends(get_db)):
    db_divisi = models.Divisi(**divisi.model_dump())
    db.add(db_divisi)
    db.commit()
    db.refresh(db_divisi)
    return db_divisi

@app.post("/api/blok", response_model=schemas.BlokOut, status_code=201)
def create_blok(blok: schemas.BlokCreate, db: Session = Depends(get_db)):
    db_blok = models.Blok(**blok.model_dump())
    db.add(db_blok)
    db.commit()
    db.refresh(db_blok)
    return db_blok
