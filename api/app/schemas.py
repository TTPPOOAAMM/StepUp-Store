from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, EmailStr, Field

class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=100)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    middle_name: Optional[str] = Field(default=None, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=30)
    default_address: Optional[str] = Field(default=None, max_length=400)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class ProfileUpdateRequest(BaseModel):
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    middle_name: Optional[str] = Field(default=None, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=30)
    default_address: Optional[str] = Field(default=None, max_length=400)


class ChangePasswordRequest(BaseModel):
    old_password: str
    new_password: str = Field(min_length=6, max_length=100)


class ChangeEmailRequest(BaseModel):
    new_email: EmailStr
    password: str


class CategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: Optional[str] = None


class BrandCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    country: Optional[str] = Field(default=None, max_length=80)


class ProductCreate(BaseModel):
    category_id: int
    brand_id: int
    name: str = Field(min_length=2, max_length=200)
    description: Optional[str] = None
    base_price: Decimal = Field(gt=0)
    gender: Literal["men", "women", "unisex", "kids"]
    season: Literal["winter", "summer", "demi", "all"]
    material: str = Field(min_length=2, max_length=100)
    image_url: Optional[str] = Field(default=None, max_length=500)


class ProductUpdate(ProductCreate):
    is_active: bool = True


class VariantCreate(BaseModel):
    sku: str = Field(min_length=3, max_length=64)
    size_eu: Decimal = Field(ge=16, le=52)
    color: str = Field(min_length=2, max_length=50)
    stock_quantity: int = Field(ge=0)


class VariantStockUpdate(BaseModel):
    stock_quantity: int = Field(ge=0)


class DiscountCreate(BaseModel):
    product_id: int
    discount_percent: Decimal = Field(gt=0, le=90)
    start_date: datetime
    end_date: datetime


class ReviewCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=2000)


class CartItemAdd(BaseModel):
    variant_id: int
    quantity: int = Field(ge=1, le=20)


class CartItemUpdate(BaseModel):
    quantity: int = Field(ge=1, le=20)


class OrderCreate(BaseModel):
    payment_method_id: int
    delivery_method_id: int
    delivery_address: str = Field(min_length=5, max_length=400)


class OrderStatusUpdate(BaseModel):
    status_code: Literal["new", "confirmed", "shipped", "delivered", "cancelled", "returned"]
    is_paid: Optional[bool] = None


class ReturnCreate(BaseModel):
    order_item_id: int
    quantity: int = Field(ge=1)
    reason: str = Field(min_length=3, max_length=1000)
    restock: bool = True


class RoleAssignRequest(BaseModel):
    role_name: Literal["customer", "manager", "admin"]


class BlockUserRequest(BaseModel):
    is_blocked: bool


class SettingUpdateRequest(BaseModel):
    setting_value: str
    description: Optional[str] = None