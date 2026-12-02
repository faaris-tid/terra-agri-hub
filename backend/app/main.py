from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from sqlalchemy import text, func
from passlib.context import CryptContext
from jose import jwt, JWTError
from datetime import datetime, timedelta, timezone
from typing import List

from .database import engine, Base, get_db
from .config import settings
from . import models, schemas

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Terra Agri Hub API",
    description="Backend WebGIS Operasional Perkebunan (PostGIS + COG)",
    version="0.3.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

def create_access_token(data: dict):
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)

def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Sesi tidak valid atau telah berakhir",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    user = db.query(models.User).filter(models.User.username == username).first()
    if user is None:
        raise credentials_exception
    return user

def to_postgis_multipolygon(geojson_str: str | None):
    if not geojson_str:
        return None
    return func.ST_Multi(func.ST_SetSRID(func.ST_GeomFromGeoJSON(geojson_str), 4326))

def serialize_estate(estate: models.Estate, db: Session) -> dict:
    est_geom = db.execute(
        text("SELECT ST_AsGeoJSON(geom) FROM estates WHERE id = :id"), {"id": estate.id}
    ).scalar()
    divisi_items = []
    for d in estate.divisi_list:
        div_geom = db.execute(
            text("SELECT ST_AsGeoJSON(geom) FROM divisi WHERE id = :id"), {"id": d.id}
        ).scalar()
        blok_items = []
        for b in d.blok_list:
            blok_geom = db.execute(
                text("SELECT ST_AsGeoJSON(geom) FROM blok WHERE id = :id"), {"id": b.id}
            ).scalar()
            blok_items.append({
                "id": b.id,
                "divisi_id": b.divisi_id,
                "kode_blok": b.kode_blok,
                "tahun_tanam": b.tahun_tanam,
                "luas_ha": b.luas_ha,
                "jumlah_pokok": b.jumlah_pokok,
                "geom_geojson": blok_geom,
            })
        divisi_items.append({
            "id": d.id,
            "estate_id": d.estate_id,
            "kode_divisi": d.kode_divisi,
            "nama_divisi": d.nama_divisi,
            "geom_geojson": div_geom,
            "blok_list": blok_items,
        })
    return {
        "id": estate.id,
        "kode_estate": estate.kode_estate,
        "nama_estate": estate.nama_estate,
        "default_utm_epsg": estate.default_utm_epsg,
        "geom_geojson": est_geom,
        "divisi_list": divisi_items,
    }

@app.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    postgis_ver = db.execute(text("SELECT PostGIS_Version();")).scalar()
    return {"status": "ok", "database": "connected", "postgis_version": postgis_ver}

# --- Autentikasi & Profil ---
@app.post("/api/auth/register", response_model=schemas.UserOut, status_code=201)
def register_user(user: schemas.UserCreate, db: Session = Depends(get_db)):
    if db.query(models.User).filter(models.User.username == user.username).first():
        raise HTTPException(status_code=400, detail="Username sudah terdaftar")
    db_user = models.User(
        username=user.username,
        full_name=user.full_name,
        hashed_password=pwd_context.hash(user.password),
        role=user.role,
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

@app.get("/api/auth/me", response_model=schemas.UserOut)
def read_me(current_user: models.User = Depends(get_current_user)):
    return current_user

# --- Hierarki Kebun: Estate -> Divisi -> Blok ---
@app.post("/api/estates", response_model=schemas.EstateOut, status_code=201)
def create_estate(
    estate: schemas.EstateCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    db_estate = models.Estate(
        kode_estate=estate.kode_estate,
        nama_estate=estate.nama_estate,
        default_utm_epsg=estate.default_utm_epsg,
        geom=to_postgis_multipolygon(estate.geojson),
    )
    db.add(db_estate)
    db.commit()
    db.refresh(db_estate)
    return serialize_estate(db_estate, db)

@app.get("/api/estates", response_model=List[schemas.EstateOut])
def list_estates(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    estates = db.query(models.Estate).all()
    return [serialize_estate(e, db) for e in estates]

@app.post("/api/divisi", status_code=201)
def create_divisi(
    divisi: schemas.DivisiCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    db_divisi = models.Divisi(
        estate_id=divisi.estate_id,
        kode_divisi=divisi.kode_divisi,
        nama_divisi=divisi.nama_divisi,
        geom=to_postgis_multipolygon(divisi.geojson),
    )
    db.add(db_divisi)
    db.commit()
    db.refresh(db_divisi)
    return {"id": db_divisi.id, "kode_divisi": db_divisi.kode_divisi, "nama_divisi": db_divisi.nama_divisi}

@app.post("/api/blok", status_code=201)
def create_blok(
    blok: schemas.BlokCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    db_blok = models.Blok(
        divisi_id=blok.divisi_id,
        kode_blok=blok.kode_blok,
        tahun_tanam=blok.tahun_tanam,
        luas_ha=blok.luas_ha,
        jumlah_pokok=blok.jumlah_pokok,
        geom=to_postgis_multipolygon(blok.geojson),
    )
    db.add(db_blok)
    db.commit()
    db.refresh(db_blok)
    return {"id": db_blok.id, "kode_blok": db_blok.kode_blok}
