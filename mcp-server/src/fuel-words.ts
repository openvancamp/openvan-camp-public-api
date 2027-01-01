// Generated from the website config by scripts/sync-fuel-words.php. Do not edit by hand.

/** Everyday fuel words (lower case, no accents) and the price key they mean. */
export const FUEL_WORDS: Record<string, string> = {
    "gasoline": "gasoline",
    "petrol": "gasoline",
    "unleaded": "gasoline",
    "benzin": "gasoline",
    "benzine": "gasoline",
    "benzina": "gasoline",
    "bensin": "gasoline",
    "bensiin": "gasoline",
    "benziini": "gasoline",
    "bensa": "gasoline",
    "gasolina": "gasoline",
    "bencina": "gasoline",
    "essence": "gasoline",
    "sans plomb": "gasoline",
    "sin plomo": "gasoline",
    "bleifrei": "gasoline",
    "blyfri": "gasoline",
    "kursunsuz": "gasoline",
    "eurosuper": "gasoline",
    "gasohol": "gasoline",
    "mogas": "gasoline",
    "motor spirit": "gasoline",
    "pms": "gasoline",
    "ulp": "gasoline",
    "бензин": "gasoline",
    "аи": "gasoline",
    "бензин аи": "gasoline",
    "xang": "gasoline",
    "بنزين": "gasoline",
    "בנזין": "gasoline",
    "βενζινη": "gasoline",
    "αμολυβδη": "gasoline",
    "汽油": "gasoline",
    "ガソリン": "gasoline",
    "휘발유": "gasoline",
    "diesel": "diesel",
    "disel": "diesel",
    "dizel": "diesel",
    "diisel": "diesel",
    "derv": "diesel",
    "ago": "diesel",
    "gas oil": "diesel",
    "gasoil": "diesel",
    "gasoleo": "diesel",
    "gasolio": "diesel",
    "gazole": "diesel",
    "gazoil": "diesel",
    "mazot": "diesel",
    "mazut": "diesel",
    "motorin": "diesel",
    "motorina": "diesel",
    "gazolaj": "diesel",
    "nafte": "diesel",
    "motorova nafta": "diesel",
    "acpm": "diesel",
    "petrodiesel": "diesel",
    "hsd": "diesel",
    "ulsd": "diesel",
    "дизель": "diesel",
    "дизтопливо": "diesel",
    "дизельное топливо": "diesel",
    "солярка": "diesel",
    "соляра": "diesel",
    "дт": "diesel",
    "дп": "diesel",
    "дизел": "diesel",
    "нафта": "diesel",
    "سولار": "diesel",
    "ديزل": "diesel",
    "مازوت": "diesel",
    "סולר": "diesel",
    "πετρελαιο κινησης": "diesel",
    "ντιζελ": "diesel",
    "柴油": "diesel",
    "軽油": "diesel",
    "ディーゼル": "diesel",
    "경유": "diesel",
    "lpg": "lpg",
    "gpl": "lpg",
    "glp": "lpg",
    "autogas": "lpg",
    "autogaz": "lpg",
    "autogass": "lpg",
    "otogaz": "lpg",
    "autoplin": "lpg",
    "avtoplin": "lpg",
    "tng": "lpg",
    "propane": "lpg",
    "propan": "lpg",
    "butane": "lpg",
    "gaz": "lpg",
    "газ": "lpg",
    "суг": "lpg",
    "пропан": "lpg",
    "пропан бутан": "lpg",
    "автогаз": "lpg",
    "сжиженный газ": "lpg",
    "غاز": "lpg",
    "υγραεριο": "lpg",
    "オートガス": "lpg",
    "cng": "cng",
    "gnv": "cng",
    "gnc": "cng",
    "gncv": "cng",
    "methane": "cng",
    "metano": "cng",
    "methan": "cng",
    "erdgas": "cng",
    "natural gas": "cng",
    "gas natural": "cng",
    "fordonsgas": "cng",
    "метан": "cng",
    "кпг": "cng",
    "dogalgaz": "cng",
    "e85": "e85",
    "ethanol": "e85",
    "etanol": "e85",
    "bioethanol": "e85",
    "superethanol": "e85",
    "alcohol": "e85",
    "alcool": "e85",
    "этанол": "e85",
    "спирт": "e85",
    "kerosene": "kerosene",
    "kerosin": "kerosene",
    "kerosene lamp oil": "kerosene",
    "paraffin": "kerosene",
    "parafina": "kerosene",
    "queroseno": "kerosene",
    "querosene": "kerosene",
    "kerosen": "kerosene",
    "dpk": "kerosene",
    "gazyagi": "kerosene",
    "керосин": "kerosene"
};

/** Words whose meaning depends on the country: «nafta» is petrol in Argentina and diesel in the Czech Republic. */
export const FUEL_WORDS_BY_COUNTRY: Record<string, Record<string, string>> = {
    "AR": {
        "nafta": "gasoline"
    },
    "UY": {
        "nafta": "gasoline"
    },
    "PY": {
        "nafta": "gasoline",
        "alconafta": "gasoline"
    },
    "CZ": {
        "nafta": "diesel"
    },
    "SK": {
        "nafta": "diesel"
    },
    "AL": {
        "nafta": "diesel"
    },
    "XK": {
        "nafta": "diesel"
    },
    "SI": {
        "nafta": "diesel"
    },
    "HR": {
        "nafta": "diesel"
    },
    "RS": {
        "nafta": "diesel"
    },
    "BA": {
        "nafta": "diesel"
    },
    "ME": {
        "nafta": "diesel"
    },
    "MK": {
        "nafta": "diesel"
    },
    "BG": {
        "nafta": "diesel"
    },
    "EG": {
        "solar": "diesel"
    },
    "ID": {
        "solar": "diesel",
        "bensin": "gasoline"
    },
    "CL": {
        "petroleo": "diesel",
        "bencina": "gasoline"
    },
    "GR": {
        "petrelaio": "diesel"
    },
    "CY": {
        "petrelaio": "diesel"
    },
    "IL": {
        "solar": "diesel"
    },
    "US": {
        "gas": "gasoline"
    },
    "CA": {
        "gas": "gasoline"
    },
    "PR": {
        "gas": "gasoline"
    },
    "BR": {
        "alcool": "e85"
    }
};
