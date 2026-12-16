# CLAUDE.md — Documento de Traspaso (Handover) · dar2.cl

> **Propósito:** este archivo es la guía definitiva para cualquier asistente de IA (Claude Code, OpenCode, etc.) que trabaje en este repositorio. Resume comandos, arquitectura, convenciones y el estado de migración del proyecto.
>
> **Proyecto:** sitio web de **DAR2 Servicios Audiovisuales** — productora audiovisual B2B en Santiago de Chile (streaming, live shopping, video corporativo, estudio virtual, etc.).
> **Sitio en producción:** https://dar2.cl/
> **Última actualización del handover:** 2026-10-25
> **Idioma del proyecto:** español de Chile (es-CL). Todo el contenido, comentarios y nombres de dominio están en español.

---

## 1. COMANDOS DE DESARROLLO

**Runtime requerido:** Node.js `>=22.12.0`. Gestor: `npm` (hay `package-lock.json`; el Docker usa `npm ci`).

### Comandos principales (Astro)

| Comando | Acción |
| :--- | :--- |
| `npm install` | Instala dependencias |
| `npm run dev` | Servidor de desarrollo en **http://localhost:4321** (con HMR) |
| `npm run build` | Compila el sitio estático a `./dist/` |
| `npm run preview` | Sirve localmente el `./dist/` ya compilado |
| `npm run astro -- <cmd>` | Ejecuta el CLI de Astro (ej. `npm run astro -- check`) |

### Scripts de procesamiento de imágenes (build-time, con `sharp`)

Se corren manualmente cuando se agregan imágenes nuevas. Pipeline típico: **resize → optimize → cards → responsive**.

| Comando | Acción |
| :--- | :--- |
| `npm run resize:images` | Reduce imágenes > 1200px a máx 1200px (in-place, vía archivo temporal) |
| `npm run optimize:images` | Genera variantes **WebP + AVIF** de los PNG/JPG y cuantiza el fallback PNG a paleta |
| `npm run generate:cards` | Genera versiones `-card` (730px) y `-card-sm` (365px) para srcset |
| `npm run generate:responsive` | Genera variantes `-480`/`-800`/`-1200` para heroes (srcset responsive) |
| `npm run generate:hashes` | Regenera `src/data/image-hashes.json` (cache busting `?v=<hash>`) |
| `npm run generate:favicons` | Regenera favicons (cuadrado naranja #FF4500 + cámara, vía SVG inline) |
| `npm run generate:og` | Genera la imagen Open Graph social |
| `npm run generate:ico` | Genera `favicon.ico` (con `png-to-ico`) |

> **Cache busting:** `npm run build` corre `generate-image-hashes.mjs` automáticamente antes de Astro. `Picture.astro` y `Base.astro` (preload del LCP) agregan `?v=<hash-de-contenido>` a cada URL de imagen, así que un cambio de bytes estrena URL e invalida Cloudflare y el navegador **sin purgar caché**. No hay que hacer nada manual al desplegar. Si editas imágenes en local, corre `npm run generate:hashes` para que `npm run dev` use hashes frescos (el JSON se commitea).

### Testing, Linting y Formateo

> ⚠️ **NO hay framework de tests, ni ESLint, ni Prettier configurados.** No existen scripts `test`/`lint`/`format`.
> - La única validación de tipos es vía `tsconfig.json` (`astro/tsconfigs/strict`). Para chequear tipos: `npm run astro -- check`.
> - La "prueba" estándar antes de un commit es: **`npm run build`** debe completar sin errores (43 URLs + 404 = 44 páginas a la fecha).

### Despliegue (Deploy)

**No hay comando de deploy manual.** El despliegue es **automático por git push**:

1. El sitio se hostea en un **VPS con Coolify** (no Vercel/Netlify).
2. **`git push origin main`** dispara que Coolify reconstruya la imagen Docker y redespliegue.
3. El build se hace dentro del `Dockerfile` (multi-stage): `node:22-alpine` compila Astro → `nginx:alpine` sirve `dist/` con `nginx.conf`.
4. **Cloudflare** está delante como CDN (termina HTTPS, cachea, Bot Fight Mode).
5. Cambios en **`nginx.conf`** (reglas SEO) también requieren `git push` → redeploy de Coolify para tomar efecto (no necesitan `npm run build`).

> **Rama de producción:** `main`. Todo lo que entra a `main` se despliega. No hay staging.

---

## 2. ARQUITECTURA Y TECNOLOGÍAS

### Stack principal

- **Framework:** [Astro](https://astro.build/) `^6.1.8` en modo **SSG (static site generation)**. Output 100% estático, cero JS de framework en cliente.
- **Estilos:** [Tailwind CSS](https://tailwindcss.com/) `^4.2.4` vía plugin `@tailwindcss/vite` (Tailwind v4, **sin `tailwind.config.js`** — se configura en CSS). Complementado con bloques `<style>` scoped por componente.
- **Tipografía:** `@fontsource-variable/inter` `^5.2.8` (Inter variable, self-hosted, con preload de woff2 normal + italic).
- **Imágenes:** `sharp` `^0.34.5` (devDep) para el pipeline de optimización. Servidas con `<picture>` (AVIF → WebP → fallback).
- **Favicon .ico:** `png-to-ico` `^3.0.1` (devDep).
- **Sitemap automático:** `@astrojs/sitemap` `^3.7.2` activo en `astro.config.mjs` (`integrations: [sitemap()]`). Genera `sitemap-index.xml` + `sitemap-0.xml` en cada build con todas las páginas — siempre sincronizado.

### Infraestructura

`Cliente → Cloudflare (CDN/TLS) → Traefik (Coolify, termina TLS) → nginx (:80, HTTP) → archivos estáticos`

- **`Dockerfile`:** multi-stage. Stage 1 (`node:22-alpine`) hace `npm ci` + `npm run build`. Stage 2 (`nginx:alpine`) copia `dist/` a `/usr/share/nginx/html` y `nginx.conf` a `/etc/nginx/conf.d/default.conf`.
- **`nginx.conf`:** contiene la lógica SEO crítica. Reglas clave:
  - 301 `www.dar2.cl` → `dar2.cl` (apex).
  - `listen 80 default_server` (CRÍTICO: sin esto, las requests a `dar2.cl` caen en el server block de www y crean loop infinito).
  - 301 trailing-slash canónico (`/ruta` → `/ruta/`).
  - **410 Gone** para spam legacy de WordPress (`/wp-*`) y del hackeo de Bluehost (`*.html`, `/products/`).
  - 301 `/sitemap.xml` y `/sitemap-manual.xml` → `/sitemap-index.xml` (el sitemap viejo redirige al automático).
  - Cache headers (1 año immutable para assets `_astro/` e imágenes).
  - Security headers (HSTS, CSP, X-Frame-Options, etc.) y `Content-Signal: search=yes, ai-train=no, ai-input=yes` (postura frente a crawlers de IA, coherente con `robots.txt` y `llms.txt`).

### Patrón de diseño

No es Clean Architecture ni MVC. Es el patrón idiomático de **Astro: content-driven + componentes**:

- **Datos centralizados en `src/data/servicios.js`:** un array de objetos JS, uno por servicio (8 servicios). Cada objeto define `slug`, `title`, `seoTitle`, `seoDescription`, `tagline` (HTML del H1), `heroEyebrow`, `description`, `longDescription[]`, `process[]`, `forWhom`, `bullets[]`, `benefits[]`, `cases[]`, `faqs[]`, etc. **Es la fuente de verdad de los servicios.**
- **Páginas de servicio generadas dinámicamente:** `src/pages/servicios/[slug].astro` usa `getStaticPaths()` sobre `servicios.js`. **Excepción:** `filtros-ar` está excluido del template dinámico y tiene su propia página `src/pages/servicios/filtros-ar.astro` (pero también lee de `servicios.js`).
- **Content Collections para el portafolio:** `src/content/portafolio/*.md` validados por Zod schema en `src/content.config.js` (campos: `titulo`, `cliente`, `sector`, `descripcion`, `anio`, `tipo` [enum], `youtube_url?`, `thumbnail?`, `destacado`).
- **JS de cliente = vanilla** dentro de bloques `<script>` en los `.astro` (no hay React/Vue/Svelte). Ejemplos: lightbox de video, slider de Instagram, validación del formulario, shuffle del portafolio.
- **Schema.org JSON-LD inline:** cada página inyecta su structured data como `<script type="application/ld+json">` (LocalBusiness, Service, FAQPage, Article/BlogPosting, BreadcrumbList, VideoObject, etc.).

### Estructura de carpetas (real, en `main`)

```
/
├── public/
│   ├── images/{clientes,portafolio,servicios,galeria,blog,nosotros}/  # AVIF+WebP+fallback
│   ├── videos/
│   ├── llms.txt                 # índice para crawlers de IA (+ /.well-known/llms.txt)
│   ├── robots.txt               # permite todos los bots + AI crawlers; apunta a sitemap-index.xml
│   └── .well-known/security.txt
│   # sitemap-index.xml + sitemap-0.xml se generan en build (@astrojs/sitemap), no viven en public/
├── src/
│   ├── components/              # 9 componentes Astro
│   │   ├── Nav.astro            # header sticky + menú mobile (aria-current)
│   │   ├── Footer.astro         # footer 4 columnas + Instagram + WhatsApp
│   │   ├── Picture.astro        # <picture> responsive AVIF/WebP/fallback (props: responsive, sizes)
│   │   ├── VideoCard.astro      # card de video YouTube del portafolio
│   │   ├── Reveal.astro         # animación scroll-reveal (prop: delay)
│   │   ├── TTSPlayer.astro      # reproductor Text-to-Speech para blog posts
│   │   ├── CasosDestacados.astro # casos del servicio / casos hermanos (data-driven)
│   │   ├── BlogRelacionados.astro # "Sigue leyendo" al final de cada post
│   │   └── ScrollToTop.astro
│   ├── content/portafolio/*.md  # 20 proyectos del portafolio (content collection)
│   ├── content.config.js        # Zod schema de la colección portafolio
│   ├── data/servicios.js        # FUENTE DE VERDAD de los 8 servicios
│   ├── data/casos.js            # FUENTE DE VERDAD de los 10 casos de éxito
│   ├── data/blog.js             # FUENTE DE VERDAD de los 15 posts del blog
│   ├── layouts/Base.astro       # layout único: <head> SEO, schema Org/WebSite, GTM, fonts, slots
│   ├── pages/
│   │   ├── index.astro          # home (hero, servicios, portafolio, clientes, cifras, Instagram)
│   │   ├── contacto.astro       # formulario (Web3Forms + WhatsApp) + mapa
│   │   ├── nosotros.astro
│   │   ├── portafolio.astro
│   │   ├── privacidad.astro
│   │   ├── 404.astro            # única página con <meta robots noindex>
│   │   ├── servicios/{index,[slug],filtros-ar}.astro
│   │   ├── casos/{index, ...}.astro      # 10 casos de éxito detallados
│   │   └── blog/{index, ...}.astro       # 15 blog posts (índice + artículos)
│   └── styles/global.css
├── scripts/*.mjs                # 6 scripts de imágenes/favicons (sharp)
├── astro.config.mjs             # site=dar2.cl, inlineStylesheets:'always', integrations:[]
├── nginx.conf                   # reglas SEO (301/410/cache/security)
├── Dockerfile                   # multi-stage build
├── tsconfig.json                # extends astro/tsconfigs/strict
└── *.md                         # README + documentos SEO de referencia (ver sección 4)
```

---

## 3. GUÍA DE ESTILO DE CÓDIGO

Reglas detectadas en el código existente. **Respetarlas para mantener consistencia.**

### Idioma

- **Todo en español:** contenido visible, comentarios, slugs de URL (`/servicios/estudio-virtual/`), nombres de campos de datos (`titulo`, `cliente`, `tagline`), claves de objetos.
- Las **keywords del lenguaje** (JS/TS) son inglés obviamente (`const`, `function`). Los nombres de variables internas mezclan: la mayoría en español/spanglish (`servicio`, `relacionados`, `logosDir`).
- Comentarios: en español, explicativos del **porqué** (no del qué). A veces **sin tildes** (estilo del repo, ej. `// Multicamara...`). No es obligatorio quitar tildes, pero no sorprenderse.

### TypeScript / JavaScript

- `tsconfig.json` extiende **`astro/tsconfigs/strict`** (modo estricto).
- La mayor parte del código es **JS plano dentro de `.astro`** (frontmatter `---`). Los scripts de cliente (`<script>`) a veces usan anotaciones TS (ej. `const form = document.getElementById('contact-form') as HTMLFormElement | null`).
- Los datos (`servicios.js`) y scripts de build (`scripts/*.mjs`) son **JS puro (ESM)**, sin tipos.
- **ESM en todo el proyecto** (`"type": "module"` en package.json). Imports con `import`, no `require`.
- Manejo de errores: defensivo y silencioso en cliente (ej. `fetch(...).catch(() => {})` en el formulario para no bloquear el flujo a WhatsApp). Guard clauses con optional chaining (`el?.addEventListener`).

### Convenciones de nombres

- **Componentes Astro:** `PascalCase.astro` (`Nav.astro`, `VideoCard.astro`).
- **Páginas:** `kebab-case.astro` o el slug del contenido. Rutas dinámicas con `[slug].astro`.
- **Slugs y archivos de contenido:** `kebab-case` en español (`cirugia-robotica-clinica-santa-maria.md`).
- **Datos/variables:** `camelCase` (`seoTitle`, `heroEyebrow`, `logosDir`).
- **Clases CSS scoped:** estilo BEM-light con prefijo de sección (`.footer-col`, `.blog-card`, `.ig-card-overlay`, `.svc-process-step`).

### Estilos (CSS / Tailwind)

- **Tailwind utility-first** inline en el markup para layout/espaciado.
- Bloques **`<style>` scoped** por componente para lo complejo (animaciones, hovers, gradientes), usando **CSS custom properties** y los colores de marca hardcodeados.
- `astro.config.mjs` tiene **`inlineStylesheets: 'always'`** → todo el CSS va inline en el `<head>` (decisión de performance: elimina render-blocking; el HTML pesa ~10KB más pero gana ~460ms de FCP/LCP, y Cloudflare lo comprime con Brotli).

### Paleta y tipografía — **FIJAS, NO CAMBIAR**

| Token | Valor | Uso |
| :--- | :--- | :--- |
| Naranja primario | `#FF4500` | Acentos, CTAs, favicon |
| Naranja contraste | `#E63E00`, `#C53700` | Texto pequeño naranja (cumple WCAG AA) |
| Texto/negro | `#1a1a1a` | Titulares, texto principal |
| Grises de texto | `#666`, `#555` | Texto secundario (cumplen 4.5:1 sobre blanco) |
| Tipografía | **Inter** (variable) | Toda la tipografía |

> Se hizo un trabajo deliberado de **contraste WCAG AA**: no usar `#888`/`#999` para texto pequeño (no pasan 4.5:1). Mantener `#666`/`#555`.

### Reglas estrictas del proyecto (impuestas por el dueño)

1. ⛔ **NO modificar el flujo del formulario de contacto ni el parámetro `?servicio=<slug>`.** El `value` de cada `<option>` (ej. `circuito-cerrado`) es parte del flujo y NO debe cambiar aunque el texto visible se renombre.
2. ⛔ **NO agregar dependencias** a `package.json` salvo que sea estrictamente necesario y se justifique.
3. ⛔ **NO cambiar la paleta de colores ni la tipografía.**
4. ⛔ **NO romper el SEO que ya funciona** (schemas, canonicals, redirects, sitemap).
5. 💻 **Entorno de desarrollo: Windows + PowerShell.** No asumir bash/Unix por defecto (aunque hay bash disponible). Cuidado con `/dev/null` (usar `$null`), variables de entorno (`$env:VAR`), etc.
6. 🔄 **Mantener `llms.txt` sincronizado (GEO/IA):** cada vez que se actualice contenido visible del sitio (casos, blog, servicios, home, textos), actualizar también `public/llms.txt` y `public/llms-full.txt` — son **manuales**, no se generan en el build. Incluir el campo `Last updated` de `llms.txt`. Si no se tocan, las IAs (AI Overviews, ChatGPT, Perplexity) siguen citando contenido viejo.

---

## 4. ESTADO DE TRASPASO (MIGRACIÓN)

### 4.1 Últimas funcionalidades completadas con éxito

Trabajo reciente (todo desplegado en producción, `main`):

- ✅ **Favicon "app icon":** cuadrado naranja `#FF4500` + cámara blanca, visible en light/dark (se eliminaron las variantes `-dark` vacías). Generado vía `scripts/generate-favicons.mjs`.
- ✅ **Footer rediseñado** a 4 columnas + bloque "Síguenos" con link a Instagram (`@dar2.cl`).
- ✅ **Sección de Instagram en la home** con el web component de **Behold.so** (`feed-id="L5VGbKK8n3XzIZpmneCs"`) — auto-actualiza cuando se publica en Instagram. Cero mantenimiento.
- ✅ **Formulario de contacto con doble captura:** `await fetch` a **Web3Forms** (captura server-side garantizada, llega a carlos@dar2.cl) + apertura de WhatsApp. Incluye `replyto` al email del cliente, `from_name` y feedback visual (loading/success/error). El auto-reply al cliente quedó descartado (es feature de pago de Web3Forms).
- ✅ **SEO on-page por servicio:** `seoTitle` con la keyword real al frente (ej. "Productora de streaming corporativo en Santiago"), `seoDescription` con variantes + geo. Sufijo de marca global acortado a `| DAR2` (vía `fullTitle` en `Base.astro`).
- ✅ **Renombre de servicio:** "Circuito Cerrado CCTV" → **"Multicámara para Eventos"** (atraía público de seguridad). Renombrado en nav, footer, schema, contacto, home, llms.txt. **La ruta pública es `/servicios/multicamara/`** y la antigua `/servicios/circuito-cerrado/` responde **301** (nginx). El `value` del formulario de contacto sigue siendo `circuito-cerrado` (no se tocó el flujo). El blog post educativo "circuito-cerrado-vs-streaming" se conservó (captura esa búsqueda informativa).
- ✅ **Quick wins SEO:** `aria-current="page"` en Nav, fechas de blog escalonadas, `hreflang="es-CL"` + `x-default`, schema `Blog`+`ItemList` en `/blog/`, `rel="noopener noreferrer"` en links externos.
- ✅ **Limpieza de spam del hackeo (Bluehost):** reglas **410 Gone** en `nginx.conf` para URLs de spam (`*.html`, `/products/`) que Google aún recordaba.
- ✅ **(Sesión previa con otro asistente)** 5 blog posts nuevos, componentes `Reveal.astro` y `TTSPlayer.astro`, security headers, NAP consistente.
- ✅ **Auditoría profunda (jun 2026):** fix de imágenes 404 en casos (.jpg→.png en schema + `<img>`), logo schema con dimensiones reales (400×118), `uploadDate` unificado vía `fechaVideo()`, 3 bylines de blog corregidos, 7 titles + 3 descriptions acortados a límite SERP.
- ✅ **Blog post océano azul:** "¿Cuánto cuesta un live shopping en Chile?" — keyword transaccional sin competencia de productoras.
- ✅ **Reposicionamiento Filtros AR:** Meta cerró Spark AR (14-ene-2025) → servicio + blog reescritos a **TikTok (Effect House) + Snapchat (Lens Studio)**. FAQ que captura "¿filtros de Instagram en 2026?".
- ✅ **Sitemap automático:** migrado de manual a `@astrojs/sitemap` (siempre sincronizado, 43 URLs).
- ✅ **GTM eliminado:** era peso muerto sin uso (confirmado con el dueño) — gana performance.
- ✅ **`live.dar2.cl` aclarado:** NO es spam, es la app de Live Shopping de Radio Futuro (cliente). El spam viejo ya da 404. NO eliminar.
- ✅ **Enlazado interno (oct 2026):** `src/data/casos.js` + `CasosDestacados.astro` (cada servicio enlaza sus casos y cada caso enlaza 3 hermanos) y `src/data/blog.js` + `BlogRelacionados.astro` ("Sigue leyendo" en los 15 posts). Los casos pasaron de 1-2 a 3-18 enlaces internos entrantes; los posts, de 2-4 a 2-13.

### 4.2 Estado actual del código

**El sitio está técnicamente completo y estable.** El on-page, schema, performance (CSS inline, imágenes AVIF, fonts preload) y técnico (canonicals, redirects, sitemap automático, robots) están en muy buen estado — mejor que la competencia directa. `npm run build` genera 44 páginas sin errores (43 URLs + 404).

### 4.3 Deudas técnicas y errores conocidos (de CÓDIGO)

| Item | Detalle | Acción sugerida |
| :--- | :--- | :--- |
| **Testimonios sin Review schema** | Los testimonios del home son anónimos, sin schema `Review`. | Agregar `Review` schema **solo** con nombres/empresas reales y con permiso del cliente. |
| **README desactualizado** | Dice `Base.astro` en components (está en `layouts/`), score SEO viejo, sitemap "to be retired". | Actualizar o deferir al presente CLAUDE.md. |

**Resueltas en la auditoría de junio 2026 (ya NO son deudas):** `@astrojs/sitemap` activado (sitemap automático) + sitemap manual eliminado · GTM removido · `VideoObject.uploadDate` unificado con `fechaVideo()` · imágenes 404 en casos corregidas · logo schema con dimensiones reales · titles/descriptions dentro de límite SERP · servicio Filtros AR reposicionado a TikTok/Snapchat.

### 4.4 NO son bugs de código — SEO operativo (tareas del dueño del sitio)

El sitio no aparece bien posicionado en Google **no por el código** (que está completo), sino por **falta de autoridad de dominio**. Estado en Search Console (2026-10-25): el problema "Rastreada: actualmente sin indexar" se redujo a **6 URLs**, y solo 2 son de dar2.cl — ambas ya responden 301 (`/dar2/` desde el 2026-08-08 y `/servicios/filtros-ar` → versión con slash). Las otras 4 son de `live.dar2.cl` (2 fuentes `.woff2`, el `favicon.ico` y una ficha de producto).

- ⏳ **Indexación pendiente** → se resuelve con autoridad (backlinks) + tiempo, NO con código. **No volver a "Validar corrección"** en GSC para esta categoría: Google no indexa fuentes ni favicons, así que la validación nunca va a aprobar mientras `live.dar2.cl` los sirva.
- ✅ **Subdominio `live.dar2.cl`** → NO es spam: es la app de Live Shopping de Radio Futuro (cliente), un Next.js aparte que **no** se sirve desde este repo. El spam viejo del hackeo ya da 404. **NO eliminar.** Su `robots.txt` devolvía 404 hasta oct-2026; el parche (robots.txt + `X-Robots-Tag: noindex` en assets + fichas de producto en noindex) vive en el repo hermano `live-shopping` y requiere deploy propio.
- ⏳ **Reviews en Google:** 12 actuales → meta 40+.

### 4.5 Próximos pasos (Next Steps) inmediatos

**Prioridad 1 — construir autoridad (lo único que destraba la indexación):**
1. Registrar el negocio en directorios de alta autoridad. Ver **`BACKLINKS-DIRECTORIOS.md`** (incluye NAP exacto). Empezar por **Film Commission Chile** (`.gob.cl`), **Clutch.co**, **ineventos.cl**.
2. En **Google Search Console** → solicitar indexación de las páginas "rastreada/descubierta sin indexar" + **reenviar el sitemap nuevo** (`sitemap-index.xml`; el viejo `sitemap-manual.xml` redirige a él).
3. **NO tocar `live.dar2.cl`** — es la app de un cliente (Radio Futuro). El spam viejo ya da 404; opcional retirar URLs viejas en GSC.
4. **Campaña de reviews** en Google (12 → 40). Link directo: `g.page/r/CWmX_YPPJ4VcEBM/review`.

**Prioridad 2 — deuda técnica restante (de código, opcional):**
5. Agregar `Review` schema a testimonios (requiere nombres/empresas reales con permiso).
6. Actualizar el `README.md` (quedó desfasado vs. este handover).
7. (Opcional) Crear la Ola 2 de `ESTRATEGIA-CONTENIDO-SEO.md`: subpáginas de video por industria.

### 4.6 Documentos de referencia en el repo

| Archivo | Contenido |
| :--- | :--- |
| `KEYWORDS-Y-POSICIONAMIENTO.md` | Keyword research por servicio (cómo busca la gente cada uno) + diagnóstico de indexación |
| `BACKLINKS-DIRECTORIOS.md` | Guía de link building: directorios priorizados + datos NAP exactos para citaciones |
| `GEO-CITACION-IA.md` | Checklist de citación en IA (ChatGPT/Perplexity/AI Overviews): dónde conseguir menciones externas, plantillas de outreach y medición |
| `FULL-AUDIT-REPORT.md` / `ACTION-PLAN.md` | Auditoría SEO completa (jun 2026) + plan priorizado |
| `ESTRATEGIA-CONTENIDO-SEO.md` | Inteligencia competitiva + océanos azules + plan de contenido en 3 olas |
| `AUDIT-DEEPSEEK.md` | Auditoría secundaria con hallazgos verificados contra código |

---

## Apéndice: datos operativos y claves públicas

> Estas claves son **públicas por diseño** (van en el frontend). Documentadas para referencia operativa.

- **NAP oficial:** DAR2 Servicios Audiovisuales · Av. Holanda 099, Oficina 603, Providencia, Santiago, Chile · +56 9 9843 3346 · dar2@dar2.cl
- **Web3Forms access key** (en `contacto.astro`): `8786a10e-33d3-40a3-9f1b-6570a3a3db0c` (los leads llegan a carlos@dar2.cl)
- **Behold.so feed-id** (en `index.astro`): `L5VGbKK8n3XzIZpmneCs`
- **Google Tag Manager:** removido del sitio (no se usaba). Si se reactiva, el ID era `GTM-5NBSGWM5` — preferir GA4 directo (más liviano).
- **Google review link:** `https://g.page/r/CWmX_YPPJ4VcEBM/review`
- **CSP nota:** si se agregan scripts externos (analytics, píxeles, etc.), hay que añadir sus dominios a la `Content-Security-Policy` en `nginx.conf`.

> **Nota para OpenCode:** OpenCode lee por defecto `AGENTS.md`. Si quieres que tome estas instrucciones automáticamente, crea un `AGENTS.md` con el mismo contenido (o un symlink/copia de este archivo).
