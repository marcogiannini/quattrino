# Instalar la web app de Quattrino en tu propio servidor

[Italiano](INSTALLAZIONE.md) · [English](INSTALLAZIONE.en.md) · [Français](INSTALLAZIONE.fr.md) · **Español** · [Deutsch](INSTALLAZIONE.de.md)

Con la web app tus datos están en un espacio que gestionas tú, y la app de Android puede sincronizarse con él.
Hace falta algo de soltura con sitios web. Si prefieres algo más sencillo, elige **Google Drive** en la app.

## Qué necesitas
- una cuenta de [GitHub](https://github.com)
- una cuenta de [Cloudflare](https://dash.cloudflare.com) (basta el plan gratuito)
- un ordenador con [Python 3](https://www.python.org/downloads/)

## 1. Copia el proyecto
En GitHub abre el repositorio `marcogiannini/quattrino` y pulsa **Fork**.

## 2. Publica el sitio
En Cloudflare: **Workers & Pages → Create → Pages → Import an existing Git repository**, y elige tu fork.

- Build command: `npm run build`
- Build output directory: `dist`
- Variable `NODE_VERSION`: `22`

## 3. Crea la base de datos
En Cloudflare: **Storage & databases → D1**, crea una base de datos. En su consola ejecuta:

```sql
CREATE TABLE files (name TEXT PRIMARY KEY, data BLOB NOT NULL, version INTEGER NOT NULL);
```

Después, en el proyecto Pages: **Settings → Bindings → Add → D1 database**, nombre de variable `DB`, y elige la base creada.

## 4. Configura el acceso
Descarga [`scripts/hash-password.py`](../scripts/hash-password.py) y ejecútalo:

```bash
python3 hash-password.py
```

(en Windows: `py hash-password.py`). Elige una contraseña de al menos 12 caracteres y copia el valor que aparece.

En el proyecto Pages, **Settings → Variables and Secrets** (entorno *Production*), añade como *Secret*:

| Nombre | Valor |
|---|---|
| `LOGIN_EMAIL` | tu correo |
| `LOGIN_HASH` | el valor copiado del script |
| `SESSION_SECRET` | al menos 32 caracteres aleatorios |

Por último ve a **Deployments** y repite el despliegue (**Retry deployment**).

Activa también la verificación en dos pasos en tu cuenta de Cloudflare.

## 5. Conecta la app de Android
En la app: **Ajustes → Sincronización entre dispositivos → Mi servidor**.
Escribe la dirección del sitio (por ejemplo `https://tu-proyecto.pages.dev`), pulsa **Continuar** y entra con correo y contraseña.

## 6. Actualiza la web app
Cuando salga una versión nueva, abre tu fork en GitHub y pulsa **Sync fork → Update branch**: Cloudflare vuelve a publicar el sitio por sí solo. Los datos se quedan en la base de datos. Si el sitio ya estaba abierto, ciérralo y vuelve a abrirlo.

Si usas las **personas**, actualiza la web app y todos los teléfonos antes de crear la primera.

## Conviene saber
Los datos del servidor no se cifran con una clave tuya: los protege el acceso al sitio. Quien conozca tus credenciales o entre en tu cuenta de Cloudflare puede leerlos.
