#!/usr/bin/env python3
"""Alternativa a hash-password.mjs, senza Node: python3 scripts/hash-password.py"""
import base64, getpass, hashlib, os, sys

ITERATIONS = 100_000  # limite massimo accettato da Cloudflare Workers
p1 = getpass.getpass("Password (almeno 12 caratteri): ")
if len(p1) < 12:
    sys.exit("Troppo corta: servono almeno 12 caratteri.")
if p1 != getpass.getpass("Ripeti la password: "):
    sys.exit("Le due password non coincidono.")
salt = os.urandom(16)
h = hashlib.pbkdf2_hmac("sha256", p1.encode(), salt, ITERATIONS, 32)
print("\nValore per LOGIN_HASH (copialo per intero):\n")
print(f"pbkdf2-sha256${ITERATIONS}${base64.b64encode(salt).decode()}${base64.b64encode(h).decode()}")
