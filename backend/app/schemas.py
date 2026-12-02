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

class BlokOut(BlokCreate):
    id: int
    class Config:
        from_attributes = True

class DivisiCreate(BaseModel):
    estate_id: int
    kode_divisi: str
    nama_divisi: str

class DivisiOut(DivisiCreate):
    id: int
    blok_list: List[BlokOut] = []
    class Config:
        from_attributes = True

class EstateCreate(BaseModel):
    kode_estate: str
    nama_estate: str
    default_utm_epsg: int = 32748

class EstateOut(EstateCreate):
    id: int
    divisi_list: List[DivisiOut] = []
    class Config:
        from_attributes = True
