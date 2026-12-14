import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle } from "@capacitor/haptics";

/* Titreşim: Android uygulamasında telefonun titreşim motoru (WebView navigator.vibrate'i desteklemiyor),
   tarayıcıda navigator.vibrate. Desen: [titre, bekle, titre, …] milisaniye.
   iPhone (Safari/PWA) navigator.vibrate'i desteklemez: iOS 18+'da gizli bir <input type=checkbox switch>'e dokunmak
   telefonun kendi kısa "tık" titreşimini verir; şiddet ayarlanamaz, her darbe aynı. */
export function vibrate(p: number | number[]) {
  try {
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios") {
      // iPhone uygulaması: Taptic Engine darbesi; süre yerine şiddet (kısa=hafif, uzun=güçlü)
      const arr = Array.isArray(p) ? p : [p];
      let t = 0;
      arr.forEach((ms, i) => {
        if (i % 2 === 0 && ms > 0) {
          const style = ms < 15 ? ImpactStyle.Light : ms < 35 ? ImpactStyle.Medium : ImpactStyle.Heavy;
          const fire = () => { void Haptics.impact({ style }).catch(() => {}); };
          if (t === 0) fire(); else setTimeout(fire, t);
        }
        t += ms;
      });
      return;
    }
    if (Capacitor.isNativePlatform()) {
      const arr = Array.isArray(p) ? p : [p];
      let t = 0;
      arr.forEach((ms, i) => {
        if (i % 2 === 0 && ms > 0) { const d = Math.max(15, ms); setTimeout(() => { void Haptics.vibrate({ duration: d }).catch(() => {}); }, t); }
        t += ms;
      });
      return;
    }
    if (typeof navigator.vibrate === "function") { navigator.vibrate(p); return; }
    if (isIOS()) {
      const arr = Array.isArray(p) ? p : [p];
      let t = 0;
      arr.forEach((ms, i) => {
        if (i % 2 === 0 && ms > 0) { if (t === 0) iosTick(); else setTimeout(iosTick, t); }
        t += ms;
      });
    }
  } catch { /* titreşim yok */ }
}

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let iosLabel: HTMLLabelElement | null = null;
function iosTick() {
  if (!iosLabel) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    input.setAttribute("aria-hidden", "true");
    label.setAttribute("aria-hidden", "true");
    label.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
    label.appendChild(input);
    document.body.appendChild(label);
    iosLabel = label;
  }
  iosLabel.click();
}
