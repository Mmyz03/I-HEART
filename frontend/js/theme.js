/**
 * I-HEART: Intelligent Health Evaluation And Risk Tracking
 * Brand Refresh & State Preservation Module (Light Mode Only)
 *
 * Features:
 * - I-HEART brand button refreshes the current page without redirecting
 * - Preserves and restores current scroll position across refresh
 * - Preserves entered assessment form values across refresh via sessionStorage
 * - Preserves existing assessment results on results.html without rerunning ML
 */

(function () {
  'use strict';

  var SCROLL_STATE_KEY = 'iheart_refresh_scroll';
  var FORM_DRAFT_KEY = 'iheart_refresh_form_draft';

  function saveScrollPosition() {
    try {
      var y = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
      sessionStorage.setItem(SCROLL_STATE_KEY, JSON.stringify({
        path: window.location.pathname,
        scrollY: y
      }));
    } catch (e) {
      // Ignore storage errors in restricted browser contexts
    }
  }

  function saveAssessmentFormDraft() {
    var form = document.getElementById('unified-patient-form');
    if (!form) return;

    var draft = { fields: {}, radios: {} };
    var elements = form.querySelectorAll('input, select, textarea');

    elements.forEach(function (el) {
      if (!el.name && !el.id) return;
      if (el.type === 'radio') {
        if (el.checked && el.name) {
          draft.radios[el.name] = el.value;
        }
      } else if (el.type === 'checkbox') {
        draft.fields[el.id || el.name] = el.checked;
      } else {
        draft.fields[el.id || el.name] = el.value;
      }
    });

    try {
      sessionStorage.setItem(FORM_DRAFT_KEY, JSON.stringify(draft));
    } catch (e) {
      // Ignore storage errors
    }
  }

  function restoreAssessmentFormDraft() {
    var form = document.getElementById('unified-patient-form');
    if (!form) return;

    try {
      var raw = sessionStorage.getItem(FORM_DRAFT_KEY);
      if (!raw) return;
      sessionStorage.removeItem(FORM_DRAFT_KEY);

      var draft = JSON.parse(raw);
      if (!draft) return;

      if (draft.fields) {
        Object.keys(draft.fields).forEach(function (key) {
          var el = document.getElementById(key) || form.elements[key];
          if (!el) return;
          if (el.type === 'checkbox') {
            el.checked = Boolean(draft.fields[key]);
          } else {
            el.value = draft.fields[key];
          }
        });
      }

      if (draft.radios) {
        Object.keys(draft.radios).forEach(function (name) {
          var radio = form.querySelector('input[type="radio"][name="' + name + '"][value="' + draft.radios[name] + '"]');
          if (radio) {
            radio.checked = true;
          }
        });
      }

      // Recalculate live BMI display if height/weight were restored
      var heightEl = document.getElementById('height-cm');
      if (heightEl) {
        heightEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } catch (e) {
      // Ignore malformed draft
    }
  }

  function restoreScrollPosition() {
    try {
      var raw = sessionStorage.getItem(SCROLL_STATE_KEY);
      if (!raw) return;

      var saved = JSON.parse(raw);
      if (!saved || saved.path !== window.location.pathname) {
        sessionStorage.removeItem(SCROLL_STATE_KEY);
        return;
      }

      sessionStorage.removeItem(SCROLL_STATE_KEY);
      var targetY = Number(saved.scrollY) || 0;
      if (targetY > 0) {
        requestAnimationFrame(function () {
          window.scrollTo({ top: targetY, behavior: 'auto' });
        });
      }
    } catch (e) {
      // Ignore storage errors
    }
  }

  function refreshCurrentPage(e) {
    if (e) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
    }
    saveScrollPosition();
    saveAssessmentFormDraft();
    window.location.reload();
  }

  function handleBrandKeydown(e) {
    if (!e) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar' || e.keyCode === 13 || e.keyCode === 32) {
      refreshCurrentPage(e);
    }
  }

  function initBrandRefresh() {
    var brandLinks = document.querySelectorAll('.nav-brand, #brand-link');
    brandLinks.forEach(function (el) {
      el.setAttribute('aria-label', 'Refresh current page');
      el.setAttribute('title', 'Refresh current page');
      el.removeAttribute('aria-pressed');
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');

      el.removeEventListener('click', refreshCurrentPage);
      el.removeEventListener('keydown', handleBrandKeydown);
      el.addEventListener('click', refreshCurrentPage);
      el.addEventListener('keydown', handleBrandKeydown);
    });

    restoreAssessmentFormDraft();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBrandRefresh);
  } else {
    initBrandRefresh();
  }

  window.addEventListener('load', restoreScrollPosition);
})();
