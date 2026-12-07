"""Rule-based tagging: diet, role, course, cooking method, meal type."""
import re

NON_VEG = [
    "chicken", "mutton", "lamb", "beef", "pork", "bacon", "ham", "turkey", "goat", "meat", "keema", "kheema",
    "fish", "prawn", "prawns", "shrimp", "crab", "lobster", "squid", "anchovy", "anchovies", "salmon", "tuna",
    "sardine", "sausage", "gelatin", "gelatine", "lard", "liver", "venison", "duck", "oyster", "clam",
]
NON_VEG_RE = re.compile(r"\b(" + "|".join(NON_VEG) + r")\b", re.I)
EGG_RE = re.compile(r"\beggs?\b|\bomelette\b|\bomelet\b", re.I)

DESSERT_RE = re.compile(r"\b(barfi|burfi|halwa|halva|kheer|payasam|pudding|pedha|laddu|ladoo|jalebi|gulab|sweet|"
                        r"sweetened|dessert|rasmalai|kulfi|shrikhand|mithai|syrup|cake|cookie)\b", re.I)
BEVERAGE_RE = re.compile(r"\b(lassi|drink|beverage|chai|tea|coffee|juice|sherbet|sharbat|borhani|buttermilk drink)\b", re.I)
SNACK_RE = re.compile(r"\b(fritter|pakora|pakoda|bhajji|bhaji|bonda|samosa|chaat|pani puri|bhel|dabeli|vada pav|"
                      r"snack|bada|punugu|chyueeam)\b", re.I)
BASIC_PREP_RE = re.compile(r"\b(garam masala|masala powder|curry powder|paste|tomato gravy|basic)\b", re.I)

SIDE_RE = re.compile(r"\b(chutney|chatni|raita|pickle|achar|papad|papadum|salad|poriyal|thoran|kootu|pachadi|"
                     r"thuvaiyal|thogayal|sambol|relish|dip|churri|side dish)\b", re.I)
MAIN_RE = re.compile(r"\b(curry|dal|dhal|sambar|rasam|kuzhambu|kulambu|rice|pulao|pilaf|biryani|chapati|roti|"
                     r"paratha|naan|dosa|idli|uttapam|upma|pongal|khichdi|kadhi|kadi|korma|masala|saag|palak|"
                     r"paneer|chole|cholley|rajma|aloo|gobi|baingan|bartha|bharta)\b", re.I)
TIFFIN_RE = re.compile(r"\b(dosa|idli|uttapam|upma|pongal|chapati|roti|paratha|naan|poori|puri)\b", re.I)


def tag_diet(title: str, ingredient_text: str) -> str:
    blob = f"{title}\n{ingredient_text}"
    if NON_VEG_RE.search(blob):
        return "non_veg"
    if EGG_RE.search(blob):
        return "egg"
    return "veg"


def tag_course(title: str, categories: list[str]) -> str:
    cats = " ".join(categories)
    if "Dessert" in cats or DESSERT_RE.search(title):
        return "dessert"
    if "Beverage" in cats or "Drink" in cats or BEVERAGE_RE.search(title):
        return "beverage"
    if BASIC_PREP_RE.search(title):
        return "basic_prep"
    if SNACK_RE.search(title):
        return "snack"
    return "meal"


def tag_role(title: str, header_text: str) -> str:
    if "Cookbook:Side dishes" in header_text or SIDE_RE.search(title):
        return "side"
    if MAIN_RE.search(title):
        return "main"
    return "unknown"


def tag_method(title: str, steps_text: str) -> tuple[str, bool]:
    """Return (method, confident)."""
    t, s = title.lower(), steps_text.lower()
    if "deep fr" in t or "deep-fr" in t or re.search(r"deep[- ]?fr", s):
        return "deep_fried", True
    if re.search(r"\bfried\b|\bfry\b", t):
        return "shallow_fried", True
    if "steam" in t or re.search(r"\bsteam", s):
        return "steamed", True
    if re.search(r"\bbake|\boven\b", s):
        return "baked", True
    if re.search(r"\bpressure[- ]cook|\bboil|\bsimmer", s):
        return "boiled", False
    if re.search(r"\bsaut[eé]|\bfry\b|\bfried\b", s):
        return "sauteed", False
    if re.search(r"\broast", s):
        return "roasted", False
    if steps_text:
        return "other", False
    return "other", False


def tag_meal_types(title: str, role: str) -> tuple[list[str], bool]:
    """Return (meal_types, guessed). Everything is a guess until reviewed."""
    if TIFFIN_RE.search(title):
        return ["dinner", "lunch"], True
    return ["lunch", "dinner"], True
