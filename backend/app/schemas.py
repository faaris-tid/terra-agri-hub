from pydantic import BaseModel
from typing import Optional, List

# --- Auth & User ---
class UserCreate(BaseModel):
    username: str
    full_name: str
    password: str
    role: str = "surveyor"

class UserOut(BaseModel):
    id: int
    username: str
    full_name: str
    role: str
    is_active: bool

    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str

# --- Hierarki Kebun ---
class BlokCreate(BaseModel):
    divisi_id: int
    kode_blok: str
    tahun_tanam: Optional[int] = None
    luas_ha: Optional[float] = None
    jumlah_pokok: Optional[int] = None
    geojson: Optional[str] = None

class BlokOut(BaseModel):
    id: int
    divisi_id: int
    kode_blok: str
    tahun_tanam: Optional[int] = None
    luas_ha: Optional[float] = None
    jumlah_pokok: Optional[int] = None
    geom_geojson: Optional[str] = None

    class Config:
        from_attributes = True

class DivisiCreate(BaseModel):
    estate_id: int
    kode_divisi: str
    nama_divisi: str
    geojson: Optional[str] = None

class DivisiOut(BaseModel):
    id: int
    estate_id: int
    kode_divisi: str
    nama_divisi: str
    geom_geojson: Optional[str] = None
    blok_list: List[BlokOut] = []

    class Config:
        from_attributes = True

class EstateCreate(BaseModel):
    kode_estate: str
    nama_estate: str
    default_utm_epsg: int = 32748
    geojson: Optional[str] = None

class EstateOut(BaseModel):
    id: int
    kode_estate: str
    nama_estate: str
    default_utm_epsg: int
    geom_geojson: Optional[str] = None
    divisi_list: List[DivisiOut] = []

    class Config:
        from_attributes = True
