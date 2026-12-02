from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime, Boolean
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from geoalchemy2 import Geometry
from .database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, index=True, nullable=False)
    full_name = Column(String(100), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(30), default="surveyor")  # admin, manager, surveyor
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class Estate(Base):
    __tablename__ = "estates"

    id = Column(Integer, primary_key=True, index=True)
    kode_estate = Column(String(20), unique=True, index=True, nullable=False)
    nama_estate = Column(String(100), nullable=False)
    default_utm_epsg = Column(Integer, default=32748)  # Contoh: UTM 48S
    geom = Column(Geometry(geometry_type="MULTIPOLYGON", srid=4326), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    divisi_list = relationship("Divisi", back_populates="estate", cascade="all, delete-orphan")

class Divisi(Base):
    __tablename__ = "divisi"

    id = Column(Integer, primary_key=True, index=True)
    estate_id = Column(Integer, ForeignKey("estates.id", ondelete="CASCADE"), nullable=False)
    kode_divisi = Column(String(20), index=True, nullable=False)
    nama_divisi = Column(String(100), nullable=False)
    geom = Column(Geometry(geometry_type="MULTIPOLYGON", srid=4326), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    estate = relationship("Estate", back_populates="divisi_list")
    blok_list = relationship("Blok", back_populates="divisi", cascade="all, delete-orphan")

class Blok(Base):
    __tablename__ = "blok"

    id = Column(Integer, primary_key=True, index=True)
    divisi_id = Column(Integer, ForeignKey("divisi.id", ondelete="CASCADE"), nullable=False)
    kode_blok = Column(String(30), index=True, nullable=False)
    tahun_tanam = Column(Integer, nullable=True)
    luas_ha = Column(Float, nullable=True)
    jumlah_pokok = Column(Integer, nullable=True)
    geom = Column(Geometry(geometry_type="MULTIPOLYGON", srid=4326), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    divisi = relationship("Divisi", back_populates="blok_list")
