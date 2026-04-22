# UNO — Partida contra la IA

Juego clásico de UNO construido con **HTML, CSS y JavaScript vanilla**. Sin frameworks, sin build tools, sin dependencias externas. Abrís el `index.html` y jugás.

![Preview](https://assets.gamecode.me/assets/projects/uno/full_page_desktop.png)

## Features

- **104 cartas** estándar (25 por color × 4 colores + 4 comodines)
- **4 jugadores**: vos + 3 IA (Azul, Verde, Rojo)
- **Cartas especiales**: Salto, Reversa, +2, Comodín (auto-elige color aleatorio)
- **Turnos con dirección** (Reversa invierte el sentido)
- **Detección automática de "¡UNO!"** cuando un jugador queda con 1 carta
- **Pantalla de victoria** con stats (cartas jugadas, especiales usadas, turnos) + confetti
- **Persistencia en localStorage** — cerrás la pestaña y al volver seguís donde estabas
- **Reshuffle automático** cuando se vacía el mazo de robo
- **Dark / Light mode** con toggle y persistencia
- **Responsive**: desktop muestra mesa estilo "tablero real", mobile stackea los jugadores
- **Accesibilidad**: teclado completo (flechas + Enter + D + N), aria-labels, aria-live para anuncios, focus-visible
- **Reduced motion** respetado

## Reglas (versión simplificada vs UNO real)

Esta versión es la clásica pero **sin dos reglas que vuelven el código mucho más complejo**:

- ❌ Sin Wild Draw Four (+4)
- ❌ Sin apilar +2 sobre +2 (cadenas)
- ❌ El Comodín (Wild) elige color **al azar**, no manual

Si querés esas mecánicas, está listado como "bonus challenges" en el tutorial.

## Stack

- **HTML5** semántico
- **CSS3** con custom properties, Grid, Flexbox, `clamp()`, animaciones con keyframes
- **JavaScript ES2022+** vanilla (sin transpiler)
- **Google Fonts**: Inter + Bowlby One (las cartas usan Bowlby para el look clásico de UNO)
- **Iconos**: SVG inline (cero libs)

**Cero dependencias.** Cero `node_modules`. Cero build.

## Cómo correrlo

Opción 1 — la más rápida:

```bash
open index.html
# o doble click sobre el archivo
```

Opción 2 — con servidor local (recomendado):

```bash
# Python 3
python3 -m http.server 8080

# o con Node
npx serve .
```

Y abrís `http://localhost:8080`.

## Controles

| Acción | Teclado |
|---|---|
| Navegar tu mano | Flechas ←/→ |
| Jugar carta seleccionada | Enter |
| Robar carta | D |
| Nuevo juego | N |
| Mostrar ayuda | ? |
| Cerrar modales | Esc |

## Estructura

```
uno/
├── index.html    # Shell + splash + mesa + modales
├── styles.css    # ~1360 lineas, tokens + cartas + layout responsive
├── script.js     # ~1130 lineas, estado + IA + persistencia
└── assets/
```

## Cómo personalizarlo

### Cambiar la paleta

Los 4 colores de las cartas están en custom properties al inicio de `styles.css`:

```css
:root {
  --color-red: #ef4444;
  --color-yellow: #eab308;
  --color-green: #10b981;
  --color-blue: #3b82f6;
  /* ... */
}
```

### Cambiar la dificultad de la IA

Por defecto la IA prioriza cartas especiales (+2 > Skip > Reverse > números > Wild al último). Si querés hacerla más tonta, buscá `chooseAiCard` en `script.js` y cambiá el orden de prioridades. Si querés hacerla más inteligente, la podés hacer contar cartas de cada color jugadas y preferir deshacerse del color más agotado.

### Agregar +4 y cadenas de +2

Está explicado como bonus challenge en el tutorial. Implica dos cambios grandes: (1) agregar la carta Wild+4 al mazo; (2) cambiar el handler de `+2` para detectar si el próximo jugador tiene un `+2` en la mano y dejarlo contraatacar antes de aplicar el efecto.

## Desplegarlo en GitHub Pages

```bash
git init
git add .
git commit -m "initial commit"
git branch -M main
git remote add origin https://github.com/TU-USER/uno.git
git push -u origin main
```

Luego en GitHub → Settings → Pages → Source: `main / root` → Save. En ~2 minutos tu juego vive en `https://TU-USER.github.io/uno/`.

## Licencia

MIT — usalo, modificalo, copialo, publicalo.

## Créditos

Proyecto construido siguiendo el tutorial paso a paso de [GameCode](https://gamecode.me) — plataforma gamificada de aprendizaje de programación para LATAM.

UNO es una marca registrada de Mattel. Este repo es un clon educativo sin fines comerciales, desarrollado como proyecto de portfolio para aprender máquinas de estado, event delegation y persistencia con localStorage.
