---
name: win12-skill
description: Design original desktop-style web interfaces inspired by Win12 Online's layered workspace, window chrome, and taskbar patterns.
---

# Win12-Inspired Desktop UI

Use this skill when adapting a web app into a calm, desktop-like workspace inspired by the interaction language of [Win12 Online](https://github.com/win12-online/win12). This is an independent design adaptation, not a Microsoft product or an official Win12 theme.

## Source boundaries

- Study high-level interaction patterns: a desktop backdrop, focused app window, translucent surfaces, compact navigation, taskbar/status area, and restrained motion.
- Do not copy upstream source code, screenshots, wallpapers, icons, logos, text, or other media. Create original components and assets for the product being designed.
- Win12 Online identifies its source code as EPL-2.0 and some media as CC BY-SA 4.0; check the upstream license and notices before reusing any specific material.
- Attribute the design reference in project documentation when this inspiration is used. Do not imply affiliation with Microsoft or Win12 Online.

## Design sequence

1. Identify the product's users and the primary job of the workspace. Keep its domain content more prominent than desktop decoration.
2. Define 4–6 palette tokens, one system-first font stack, a spacing scale, and a small set of surface radii before styling components.
3. Compose a responsive shell: desktop backdrop, navigation rail, titled workspace window, and a status/taskbar region containing real app state.
4. Use translucent, blurred surfaces selectively. Maintain readable text and clear boundaries over every background.
5. Give controls useful hover, focus-visible, selected, disabled, and loading states. Avoid decorative controls that do nothing.
6. Use short motion only to explain a state change. Respect `prefers-reduced-motion` and retain keyboard access on every viewport.
7. Review the rendered result at desktop and mobile widths; remove decoration that competes with the work.

## App Factory adaptation

- **Palette:** sky `#DCE8F6`, glass `#F6F9FD`, ink `#1B2533`, muted slate `#62758B`, Windows-inspired blue `#1868C2`, and mist border `#BDCCDD`. These are App Factory tokens, not copied Win12 values.
- **Typography:** platform UI fonts first (`Segoe UI`, system UI, then Chinese system fonts); use weight and size for hierarchy rather than decorative labels.
- **Layout:** left-aligned navigation and content, with an app titlebar framing the project/workflow workspace. Keep list and workflow density practical.
- **Status:** show database connectivity in the taskbar from the health endpoint; never show a hard-coded “online” state.
- **Motion and shape:** use a small radius scale and brief, purposeful easing. Keep page-level transitions subtle and honor reduced-motion preferences.
- **Responsive behavior:** convert the desktop rail into a compact horizontal navigation row, keep controls reachable, and let the taskbar fit within the mobile viewport.

## Review checklist

- Can users immediately distinguish navigation, the active workspace, and system status?
- Does each desktop metaphor represent a real app concept or action?
- Is contrast preserved on translucent surfaces and when the backdrop changes?
- Do project actions remain usable on keyboard and touch?
- Does the interface still feel like this product rather than a generic operating-system mockup?
