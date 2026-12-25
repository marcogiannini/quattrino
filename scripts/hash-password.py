#!/usr/bin/env python3
"""Alternativa a hash-password.mjs, senza Node: python3 scripts/hash-password.py"""
import base64, getpass, hashlib, locale, os, sys

TEXT = {
    "it": ("Password (almeno 12 caratteri): ", "Troppo corta: servono almeno 12 caratteri.", "Ripeti la password: ", "Le due password non coincidono.", "Valore per LOGIN_HASH (copialo per intero):"),
    "en": ("Password (at least 12 characters): ", "Too short: at least 12 characters are needed.", "Repeat the password: ", "The two passwords do not match.", "Value for LOGIN_HASH (copy all of it):"),
    "fr": ("Mot de passe (au moins 12 caractères) : ", "Trop court : il faut au moins 12 caractères.", "Répétez le mot de passe : ", "Les deux mots de passe ne correspondent pas.", "Valeur pour LOGIN_HASH (copiez-la en entier) :"),
    "es": ("Contraseña (mínimo 12 caracteres): ", "Demasiado corta: hacen falta al menos 12 caracteres.", "Repite la contraseña: ", "Las dos contraseñas no coinciden.", "Valor para LOGIN_HASH (cópialo entero):"),
    "de": ("Passwort (mindestens 12 Zeichen): ", "Zu kurz: Es sind mindestens 12 Zeichen nötig.", "Passwort wiederholen: ", "Die beiden Passwörter stimmen nicht überein.", "Wert für LOGIN_HASH (vollständig kopieren):"),
}
# Windows riporta nomi come "Italian_Italy" o "German_Germany".
_name = (os.environ.get("LANG") or (locale.setlocale(locale.LC_CTYPE, "") or "")).lower()
_names = {"it": "it", "en": "en", "fr": "fr", "es": "es", "sp": "es", "de": "de", "ge": "de"}
ASK, SHORT, AGAIN, DIFFER, VALUE = TEXT[_names.get(_name[:2], "en")]

ITERATIONS = 100_000  # limite massimo accettato da Cloudflare Workers
p1 = getpass.getpass(ASK)
if len(p1) < 12:
    sys.exit(SHORT)
if p1 != getpass.getpass(AGAIN):
    sys.exit(DIFFER)
salt = os.urandom(16)
h = hashlib.pbkdf2_hmac("sha256", p1.encode(), salt, ITERATIONS, 32)
print(f"\n{VALUE}\n")
print(f"pbkdf2-sha256${ITERATIONS}${base64.b64encode(salt).decode()}${base64.b64encode(h).decode()}")
