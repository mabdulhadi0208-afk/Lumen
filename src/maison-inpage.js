// 4.6.1: Maison for the UI Lumen draws inside web pages (Lumen Passwords and Passkeys cards, the strong password
// offer, the Translate card and bubble, and any other surface built on preload-tab.js's .nv kit). They live in closed
// shadow roots, so the chrome's stylesheets never reach them; this sheet is adopted into each one, after its own CSS,
// and turns the old Nova glass (pink, teal, nebula, glows) into paper and ink with one accent (the user's, deep emerald
// by default), serif titles and hairlines. test/mono461.js reads the colours back.
const CSS = `
.nv{--accent2:var(--accent)!important;--accent3:var(--accent)!important;--nova:var(--accent)!important;
  --fg:#15130f;--fg2:rgba(21,19,15,.64);--fg3:rgba(21,19,15,.46);--line:rgba(21,19,15,.12);--chip:rgba(21,19,15,.055);
  --glass:#fcfbf8;--glint:0;--edge:transparent;--spec:0 0 0 0 transparent;--caustic:0 0 0 0 transparent;
  --shadow:0 1px 2px rgba(21,19,15,.08),0 18px 44px -22px rgba(21,19,15,.42);--halo:0 0 0 3px color-mix(in srgb,var(--accent) 22%,transparent);
  --noir:#15130f;--on-noir:#f4efe5;--noir-2:rgba(244,239,229,.64);--noir-line:rgba(244,239,229,.18);
  --display:"Instrument Serif","Iowan Old Style","Palatino Linotype",Georgia,serif}
@media (prefers-color-scheme:dark){.nv{--fg:#f2eee5;--fg2:rgba(242,238,229,.66);--fg3:rgba(242,238,229,.46);--line:rgba(242,238,229,.12);--chip:rgba(242,238,229,.07);
  --glass:#151411;--noir:#1f1d19;--shadow:0 1px 2px rgba(0,0,0,.5),0 18px 44px -20px rgba(0,0,0,.85)}}
.nv.nv.dark{--fg:#f2eee5;--fg2:rgba(242,238,229,.66);--fg3:rgba(242,238,229,.46);--line:rgba(242,238,229,.12);--chip:rgba(242,238,229,.07);
  --glass:#151411;--noir:#1f1d19;--edge:transparent;--glint:0;--spec:0 0 0 0 transparent;--shadow:0 1px 2px rgba(0,0,0,.5),0 18px 44px -20px rgba(0,0,0,.85)}
.nv,.nv *{text-shadow:none!important}
.nv *:not(img){background-image:none!important}
.glass,.deck,.m,.mw>.m{background:var(--glass)!important;background-image:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
.glass,.m{box-shadow:inset 0 0 0 1px var(--line),var(--shadow)!important}
.deck{box-shadow:inset 0 0 0 1px var(--line)!important}
.glass::before,.glass::after,.deck::before,.deck::after,.hb::after,.hic::after{display:none!important}
.blob,.b1,.b2,.pool,.orb,.sweep,.edge,.wm,.hart,.art,.aur,.neb,.glint,.caustic,.sheen{display:none!important}
.fr{box-shadow:0 0 0 1.5px var(--fg),0 0 0 5px var(--chip)!important}
.hb,.h{background:var(--noir)!important;background-image:none!important;color:var(--on-noir)!important}
.hb *,.h *{color:var(--on-noir)!important;-webkit-text-fill-color:currentColor!important}
.hb .s,.hb small,.h small{color:var(--noir-2)!important}
.hic,.hb .bd,.ti,.k{background:transparent!important;background-image:none!important;box-shadow:inset 0 0 0 1px var(--noir-line)!important;color:var(--on-noir)!important;animation:none!important}
.hic svg{filter:none!important}
.t,.t1,h1,h2{font-family:var(--display)!important;font-weight:400!important;letter-spacing:-.005em!important;background:none!important;-webkit-text-fill-color:currentColor!important}
.hl{background:var(--chip)!important;background-image:none!important;box-shadow:inset 0 0 0 1px var(--line)!important}
.av,.tile{background:var(--fg)!important;background-image:none!important;color:var(--glass)!important;box-shadow:none!important}
.btn,.go,.chip,button{background-image:none!important;filter:none!important;text-shadow:none!important}
.btn.p,.btn.primary,.go{background:var(--fg)!important;color:var(--glass)!important;box-shadow:none!important}
.chip{background:transparent!important;box-shadow:inset 0 0 0 1px var(--line)!important;color:var(--fg)!important}
/* 4.6.2: the chosen row of the password list is solid ink with paper type (it was a pale chip under white type) */
.l .hl{background:var(--fg)!important;box-shadow:none!important}
.i.cur .u{color:var(--glass)!important}
.i.cur .d{color:color-mix(in srgb,var(--glass) 74%,transparent)!important}
.i.cur .av{box-shadow:0 0 0 1px color-mix(in srgb,var(--glass) 55%,transparent)!important}
.i.cur .go{background:transparent!important;color:var(--glass)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--glass) 45%,transparent)!important}
.i.cur .pw{background:color-mix(in srgb,var(--glass) 12%,transparent)!important;box-shadow:none!important;color:var(--glass)!important}
.i.cur .pw .n,.i.cur .pw .up{color:var(--glass)!important}.i.cur .pw .h{color:color-mix(in srgb,var(--glass) 60%,transparent)!important}
.i.cur .meter,.i.cur .meter em{color:var(--glass)!important}.i.cur .meter i{background:var(--glass)!important;box-shadow:none!important}
.i:not(.cur):hover{background:var(--chip)!important}
`
module.exports = { CSS }
