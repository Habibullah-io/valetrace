/* Included on a preview deployment so Alex can scroll and highlight that tab.
   <script src="https://valetrace.com/handover-bridge.js" data-origin="https://valetrace.com"></script> */
(function () {
  var script = document.currentScript;
  var parentOrigin = (script && script.dataset && script.dataset.origin) || '';
  function allowed(origin) {
    if (parentOrigin) return origin === parentOrigin;
    return origin === location.origin;
  }
  function highlight(el) {
    if (!el || !el.scrollIntoView) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    var previous = el.style.outline;
    el.style.outline = '3px solid #ff5a1f';
    el.style.outlineOffset = '4px';
    window.setTimeout(function () { el.style.outline = previous; el.style.outlineOffset = ''; }, 2600);
  }
  function byLabel(label) {
    if (!label) return null;
    var needle = String(label).trim().toLowerCase();
    var nodes = document.querySelectorAll('h1,h2,h3,h4,button,a,label,summary,[data-demo]');
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim().toLowerCase().indexOf(needle) !== -1) return nodes[i];
    }
    return null;
  }
  function reply(event, applied, reason) {
    if (event.source && event.source.postMessage) {
      event.source.postMessage({ source: 'valetrace-handover', type: 'applied', applied: !!applied, reason: reason || (applied ? 'ok' : 'refused') }, event.origin);
    }
  }
  window.addEventListener('message', function (event) {
    var data = event.data || {};
    if (data.source !== 'valetrace-handover' || !allowed(event.origin)) return;
    if (data.type === 'navigate' && typeof data.path === 'string' && data.path.charAt(0) === '/' && data.path.charAt(1) !== '/' && data.path.indexOf('..') === -1) {
      location.assign(data.path);
      return;
    }
    if (data.type === 'scroll') {
      var el = null;
      try { if (data.selector) el = document.querySelector(data.selector); } catch (e) { el = null; }
      highlight(el || byLabel(data.label));
      reply(event, true);
      return;
    }
    if (data.type === 'demo') {
      var target = null;
      try { if (data.selector) target = document.querySelector(data.selector); } catch (e) { target = null; }
      if (!target && data.id) target = document.querySelector('[data-demo="' + String(data.id).replace(/"/g, '') + '"]');
      var form = target && target.closest ? target.closest('form') : null;
      var risky = /pay|checkout|delete|password/i.test((form && form.getAttribute('action')) || (target && target.textContent) || '');
      if (target && target.click && !risky) target.click();
      reply(event, !!(target && !risky), risky ? 'refused' : (target ? 'ok' : 'missing'));
      return;
    }
    if (data.type === 'click' || data.type === 'fill' || data.type === 'highlight') {
      var demoId = String(data.demoId || data.id || '').replace(/"/g, '');
      var node = demoId ? document.querySelector('[data-demo="' + demoId + '"]') : null;
      var name = (node && (node.getAttribute('data-demo') || '')) || '';
      var blocked = /pay|checkout|delete|password|submit/i.test(name + ' ' + ((node && node.textContent) || ''));
      if (!node || blocked) { reply(event, false, blocked ? 'refused' : 'missing'); return; }
      if (data.type === 'fill') node.value = String(data.value || 'Sample').slice(0, 200);
      if (data.type === 'click' && node.click) node.click();
      highlight(node);
      reply(event, true, 'ok');
      return;
    }
    if (data.type === 'read_screen') {
      var headings = [];
      var marks = document.querySelectorAll('h1,h2,h3,[data-demo]');
      for (var i = 0; i < marks.length && headings.length < 20; i++) headings.push((marks[i].getAttribute('data-demo') || marks[i].textContent || '').trim().slice(0, 80));
      if (event.source && event.source.postMessage) event.source.postMessage({ source: 'valetrace-handover', type: 'screen', applied: true, route: location.pathname, headings: headings }, event.origin);
    }
  });
  if (window.opener && parentOrigin) window.opener.postMessage({ source: 'valetrace-handover', type: 'ready' }, parentOrigin);
  if (window.parent && window.parent !== window && parentOrigin) window.parent.postMessage({ source: 'valetrace-handover', type: 'ready' }, parentOrigin);
})();
