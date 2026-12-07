"""Data schema for dishes. Tamil fields are present but unused for now."""
from typing import Literal, Optional

from pydantic import BaseModel, Field

Diet = Literal["veg", "egg", "non_veg"]
Role = Literal["main", "side", "unknown"]
Course = Literal["meal", "dessert", "beverage", "snack", "basic_prep"]
Method = Literal["steamed", "boiled", "sauteed", "roasted", "baked", "shallow_fried", "deep_fried", "raw", "other"]
MealType = Literal["lunch", "dinner"]


class Ingredient(BaseModel):
    group: Optional[str] = None          # e.g. "Base", "Seasoning"
    text: str                            # as written in the source (links stripped)
    quantity: Optional[str] = None       # parsed best-effort, e.g. "1½"
    unit: Optional[str] = None           # parsed best-effort, e.g. "cup"


class Nutrition(BaseModel):
    per_serving: bool = True
    calories_kcal: Optional[float] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    fiber_g: Optional[float] = None
    estimated: bool = False


class Source(BaseModel):
    name: str
    url: str
    history_url: Optional[str] = None
    license: str
    revision: Optional[int] = None


class Dish(BaseModel):
    id: str
    name_en: str
    name_ta: Optional[str] = None        # reserved for Tamil later
    role: Role = "unknown"
    course: Course = "meal"
    diet: Diet = "veg"
    method: Method = "other"
    meal_types: list[MealType] = Field(default_factory=lambda: ["lunch", "dinner"])
    servings: Optional[str] = None
    ingredients: list[Ingredient] = Field(default_factory=list)
    steps: list[str] = Field(default_factory=list)
    recipe_available: bool = False       # False -> app shows "Recipe not available"
    nutrition: Optional[Nutrition] = None  # None -> "Nutrition not available"
    source: Source
    flags: list[str] = Field(default_factory=list)   # things the reviewer should check
    rejected_reason: Optional[str] = None            # set when auto-rejected
