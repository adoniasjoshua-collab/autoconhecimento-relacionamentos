/*
 * Medição do funil Despertar (GA4).
 * 1. Crie uma propriedade GA4 para este site e cole o ID (G-XXXXXXX) em GA_MEASUREMENT_ID.
 * 2. Vazio = não carrega o Google Analytics (os eventos ficam só no dataLayer).
 * Eventos: quiz_start, quiz_question, quiz_finished, lead_submit, quiz_complete,
 *          checkout_click, whatsapp_click, diagnostic_click.
 */
(function () {
  var GA_MEASUREMENT_ID = "";

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

  if (GA_MEASUREMENT_ID) {
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_MEASUREMENT_ID;
    document.head.appendChild(s);
    window.gtag("js", new Date());
    window.gtag("config", GA_MEASUREMENT_ID);
  }

  window.despertarTrack = function (eventName, params) {
    try {
      window.gtag("event", eventName, params || {});
    } catch (e) { /* medição nunca pode travar a página */ }
  };

  document.addEventListener("click", function (event) {
    var link = event.target.closest && event.target.closest("a[href]");
    if (!link) return;
    var href = link.getAttribute("href") || "";
    var page = location.pathname.split("/").pop() || "index.html";
    if (/hotm\.io|hotmart/i.test(href)) {
      window.despertarTrack("checkout_click", { page: page, link_text: (link.textContent || "").trim().slice(0, 60) });
    } else if (/wa\.me|whatsapp/i.test(href)) {
      window.despertarTrack("whatsapp_click", { page: page });
    } else if (/diagnostico-|teste-/i.test(href)) {
      window.despertarTrack("diagnostic_click", { page: page, destino: href.split("/").pop() });
    }
  }, true);
})();
