# CitaApp 💌

Una aplicación web para invitar a alguien especial a una cita de forma creativa e interactiva.

## ¿Cómo funciona?

La app guía al destinatario por un flujo de pasos con animaciones y un toque romántico:

```
1. Nombre      → El invitado escribe su nombre
2. Invitación  → Recibe una carta especial animada
3. Elección    → "¿Quieres salir conmigo?" — el botón "No" huye del cursor 😄
4. Detalles    → Elige el tipo de cita y preferencias opcionales
5. Calendario  → Selecciona fecha y hora disponibles
6. Confirmado  → Pantalla de celebración + emails automáticos
```

### Tipos de cita disponibles

| Tipo    | Días disponibles   | Horario    | Duración |
|---------|--------------------|------------|----------|
| Cine    | Todos              | 19h – 22h  | 4 h      |
| Café    | L–V 18h–20h / Fds 10h–20h | —  | 2 h      |
| Comida  | Fin de semana      | 12h – 16h  | 3 h      |
| Cena    | Todos              | 19h – 23h  | 3 h      |
| Ruta    | Fin de semana      | 7h – 11h   | 7 h      |

### Integración con Google Calendar

Si configuras `GCAL_ICAL_URL`, la app lee tu calendario público en formato iCal y bloquea automáticamente los días y horas en los que ya tienes eventos, evitando que el invitado pueda elegir esos huecos.

### Emails automáticos

Al confirmar la cita se envían dos correos:

- **Al organizador** — con nombre, tipo de cita, fecha y preferencias del invitado.
- **Al invitado** *(opcional, si proporcionó su email)* — confirmación con detalles y botón para añadir al Google Calendar.

## Arquitectura

```
┌─────────────────────┐     ┌──────────────────────────┐     ┌─────────────────┐
│  Frontend           │────▶│  API (Express)           │────▶│  PostgreSQL     │
│  React + Vite       │     │  /api/cita               │     │  tabla: citas   │
│  Tailwind + shadcn  │     │  /api/busy-slots         │     └─────────────────┘
│  nginx (prod)       │     │  /api/info               │
└─────────────────────┘     │  nodemailer (SMTP)       │
                            │  node-ical (Google Cal)  │
                            └──────────────────────────┘
```

## Stack tecnológico

- **Frontend**: React 18, Vite, Tailwind CSS v4, shadcn/ui, Framer Motion, date-fns
- **Backend**: Node.js, Express, nodemailer, node-ical, pg (PostgreSQL)
- **Base de datos**: PostgreSQL 16
- **Despliegue**: Docker Compose + nginx

## Instalación y puesta en marcha

### Requisitos

- Docker y Docker Compose
- Una cuenta SMTP (Gmail, Mailgun, tu proveedor de hosting…)

### 1. Clona el repositorio

```bash
git clone https://github.com/tu-usuario/citas-app.git
cd citas-app
```

### 2. Configura las variables de entorno

```bash
cp .env.example .env
```

Edita `.env` con tus datos:

```env
DB_PASSWORD=una_contraseña_segura

SMTP_HOST=smtp.tudominio.com
SMTP_PORT=587
SMTP_USER=citas@tudominio.com
SMTP_PASS=tu_contraseña_smtp
SMTP_FROM=CitaApp <citas@tudominio.com>

OWNER_NAME=Tu Nombre
OWNER_EMAIL=tu@email.com

# Opcional — URL iCal pública de Google Calendar
GCAL_ICAL_URL=https://calendar.google.com/calendar/ical/...
```

> **Cómo obtener la URL iCal de Google Calendar:**  
> Calendario > ⚙️ Configuración > tu calendario > _Integrar calendario_ > _URL secreta en formato iCal_

### 3. Arranca con Docker Compose

```bash
docker compose up -d --build
```

La app queda disponible en [http://localhost:8080](http://localhost:8080).

### 4. Personaliza el texto de la invitación

El nombre que aparece en los emails ("Tienes una cita con **X**") se toma de `OWNER_NAME` en tu `.env`. El resto del flujo es genérico y no requiere cambios en el código.

## Desarrollo local (sin Docker)

```bash
# Frontend
pnpm install
pnpm dev          # http://localhost:5173

# Backend (en otra terminal)
cd server
npm install
DATABASE_URL=postgresql://... SMTP_HOST=... node --loader ts-node/esm index.ts
```

## Esquema de base de datos

```sql
CREATE TABLE citas (
  id            SERIAL PRIMARY KEY,
  nombre        TEXT        NOT NULL,
  email_persona TEXT,
  tipo          TEXT        NOT NULL,
  preferencias  TEXT,
  fecha         TIMESTAMPTZ NOT NULL,
  accepted_at   TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## Licencia

MIT
