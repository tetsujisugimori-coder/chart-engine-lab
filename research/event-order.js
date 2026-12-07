'use strict';

const controls = new URLSearchParams(location.search);
const observe = controls.get('observe') === 'on';
const fault = controls.get('fault');
const input = document.querySelector('#value');
const move = document.querySelector('#move');
const status = document.querySelector('#status');
const svg = document.querySelector('svg');
const items = [{ id: 'a', value: 10 }, { id: 'b', value: 20 }];
const events = [];
let validDraft = true;

function record(name) {
  if (observe) {
    events.push({ name, time: performance.now(), text: svg.textContent });
  }
}

function render() {
  const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  text.setAttribute('y', '20');
  text.textContent = items.map(({ id, value }) => `${id}=${value}`).join(', ');
  svg.replaceChildren(text);
  record('render');
  if (observe) {
    requestAnimationFrame(() => record('frame'));
  }
}

input.addEventListener('focus', () => record('focus'));
input.addEventListener('blur', () => record('blur'));
input.addEventListener('input', () => {
  record('input');
  const candidate = input.value.trim();
  const value = Number(candidate);
  validDraft = candidate !== '' && Number.isFinite(value);
  input.setAttribute('aria-invalid', String(!validDraft));
  status.textContent = validDraft ? '' : '有限の数値を入力してください。';
  if (!validDraft) return;

  if (fault !== 'stale-first-value') {
    items[0].value = value;
  }
  render();
});

move.addEventListener('click', () => {
  record('move');
  if (!validDraft && fault !== 'move-on-invalid') {
    record('blocked');
    return;
  }
  items.push(items.shift());
  input.value = String(items[0].value);
  render();
});

if (observe) {
  const observer = new MutationObserver(() => record('mutation'));
  observer.observe(svg, { childList: true });
  addEventListener('pagehide', () => observer.disconnect(), { once: true });
}

render();

window.snapshot = () => ({
  ids: items.map(({ id }) => id),
  values: items.map(({ value }) => value),
  svg: svg.textContent,
  invalid: input.getAttribute('aria-invalid') === 'true',
  events: events.slice(),
});
