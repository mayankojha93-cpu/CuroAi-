# Curo AI Landing Page

Built with React, TypeScript, Tailwind CSS v4, Three.js, GSAP + ScrollTrigger, Lenis smooth scroll, and Framer Motion.

## Run Instructions
```bash
cd frontend
npm install
npm run dev
```

Production build:
```bash
cd frontend
npm run build
```

## Placeholder Assets to Replace
1. **Client Logos**: `frontend/public/logos/` lists the 15 client wordmark slots (`sbi.svg`, `icici-bank.svg`, `axis-securities.svg`, `hsbc.svg`, `bajaj-capital.svg`, `ratnaafin.svg`, `airtel.svg`, `schindler.svg`, `asian-paints.svg`, `emami.svg`, `bits-pilani.svg`, `hero.svg`, `tata-realty.svg`, `amity.svg`, `tecno.svg`). Currently rendered as styled wordmarks in `LogoMarquee.tsx`.
2. **Globe Land-Mask**: `GlobeCanvas.tsx` uses a procedural continent SDF (`isLand(lat, lon)`). Swap it with an equirectangular PNG land-mask texture if pixel-level coastline fidelity is required.
3. **Brand Accent Token**: `--accent` in `styles/globals.css` is set to `#E10072` and can be swapped to `#0F7B6C` in one line.
