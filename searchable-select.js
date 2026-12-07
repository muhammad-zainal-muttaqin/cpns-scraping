import { icon } from './icons.js?v=filter-search-2';

const controls = new WeakMap();
const menuKeys = ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'];

function searchableText(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('id-ID');
}

export function refreshSearchableSelect(select) {
  controls.get(select)?.();
}

export function enhanceSearchableSelect(select) {
  if (controls.has(select)) return;

  const field = select.closest('.field');
  const labelText = [...field.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent.trim()).join(' ').trim();
  const id = select.id || select.name;
  const wrapper = document.createElement('div');
  wrapper.className = field.className;
  wrapper.innerHTML = `
    <div id="${id}-label" class="dropdown-label"></div>
    <div class="dropdown">
      <button type="button" class="dropdown-trigger" aria-haspopup="listbox" aria-expanded="false"
        aria-controls="${id}-panel" aria-labelledby="${id}-label ${id}-value">
        <span id="${id}-value"></span>${icon('chevron')}
      </button>
      <div id="${id}-panel" class="dropdown-panel" hidden>
        <label class="dropdown-input">
          ${icon('search')}
          <input id="${id}-query" type="search" role="combobox" aria-autocomplete="list"
            aria-expanded="false" aria-controls="${id}-options" autocomplete="off" spellcheck="false">
        </label>
        <ul id="${id}-options" class="dropdown-options" role="listbox" aria-label="Pilihan"></ul>
        <p class="dropdown-empty" role="status" hidden>Pilihan tidak ditemukan.</p>
      </div>
    </div>`;
  wrapper.querySelector('.dropdown-label').textContent = labelText;
  field.replaceWith(wrapper);
  wrapper.append(select);
  select.hidden = true;

  const dropdown = wrapper.querySelector('.dropdown');
  const trigger = wrapper.querySelector('.dropdown-trigger');
  const display = trigger.querySelector('span');
  const input = wrapper.querySelector('input');
  const panel = wrapper.querySelector('.dropdown-panel');
  const list = wrapper.querySelector('.dropdown-options');
  const empty = wrapper.querySelector('.dropdown-empty');
  const isMulti = select.multiple;
  const searchLabel = `Cari ${labelText.toLocaleLowerCase('id-ID')}`;
  input.placeholder = searchLabel;
  input.setAttribute('aria-label', searchLabel);
  list.setAttribute('aria-label', labelText);
  if (isMulti) list.setAttribute('aria-multiselectable', 'true');
  let shown = [];
  let active = -1;

  function updateDisplay() {
    if (!isMulti) {
      display.textContent = select.selectedOptions[0]?.text ?? 'Pilih opsi';
      trigger.removeAttribute('title');
      return;
    }
    const chosen = [...select.selectedOptions].filter(option => option.value !== '');
    if (!chosen.length) {
      display.textContent = select.options[0]?.text ?? 'Semua';
      trigger.removeAttribute('title');
    } else if (chosen.length === 1) {
      display.textContent = chosen[0].text;
      trigger.title = chosen[0].text;
    } else {
      display.textContent = `${chosen.length} ${labelText.toLocaleLowerCase('id-ID')} dipilih`;
      trigger.title = chosen.map(option => option.text).join(', ');
    }
  }

  function revealOption(row) {
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }

  function setActive(index, scroll = true) {
    list.children[active]?.removeAttribute('data-active');
    active = index;
    const row = list.children[active];
    if (!row) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    row.dataset.active = '';
    input.setAttribute('aria-activedescendant', row.id);
    if (scroll) revealOption(row);
  }

  function positionPanel() {
    const rect = dropdown.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom;
    const above = rect.top;
    const opensUp = below < 220 && above > below;
    dropdown.dataset.direction = opensUp ? 'up' : 'down';
    dropdown.dataset.align = rect.left + panel.offsetWidth > window.innerWidth - 8 ? 'end' : 'start';
    list.style.maxHeight = `${Math.max(80, Math.min(256, (opensUp ? above : below) - 62))}px`;
  }

  function render(query, preserveScroll = false) {
    const previousScroll = list.scrollTop;
    const previousActive = active;
    const words = searchableText(query).trim().split(/\s+/);
    const hasSpecific = isMulti && [...select.selectedOptions].some(option => option.value !== '');
    shown = [...select.options].filter(option => {
      const text = searchableText(option.text);
      return !option.disabled && words.every(word => text.includes(word));
    });
    list.replaceChildren(...shown.map((option, index) => {
      const row = document.createElement('li');
      const isSelected = isMulti
        ? (option.value === '' ? !hasSpecific : option.selected)
        : option.selected;
      row.id = `${id}-option-${index}`;
      row.dataset.index = index;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(isSelected));
      row.textContent = option.text;
      if (isSelected) row.insertAdjacentHTML('beforeend', icon('check'));
      return row;
    }));
    empty.hidden = shown.length > 0;
    list.hidden = !shown.length;
    active = -1;
    positionPanel();
    if (preserveScroll) {
      setActive(previousActive >= 0 && previousActive < shown.length ? previousActive : -1, false);
      list.scrollTop = previousScroll;
    } else {
      setActive(query ? (shown.length ? 0 : -1) : shown.findIndex(option => option.selected), false);
      list.scrollTop = 0;
    }
  }

  function close(restoreFocus = false) {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    updateDisplay();
    if (restoreFocus) trigger.focus({preventScroll:true});
  }

  function open() {
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-expanded', 'true');
    input.value = '';
    render('');
    input.focus({preventScroll:true});
    if (list.children[active]) revealOption(list.children[active]);
  }

  function choose(index) {
    const option = shown[index];
    if (!option) return;
    if (isMulti) {
      if (option.value === '') {
        const hadSpecific = [...select.selectedOptions].some(item => item.value !== '');
        for (const item of select.options) item.selected = item.value === '';
        updateDisplay();
        render(input.value, true);
        if (!hadSpecific) return;
      } else {
        option.selected = !option.selected;
        const anySpecific = [...select.options].some(item => item.value !== '' && item.selected);
        for (const item of select.options) {
          if (item.value === '') item.selected = !anySpecific;
        }
        updateDisplay();
        render(input.value, true);
      }
      select.dispatchEvent(new Event('input', {bubbles:true}));
      select.dispatchEvent(new Event('change', {bubbles:true}));
      return;
    }
    const changed = select.value !== option.value;
    select.value = option.value;
    close(true);
    if (!changed) return;
    select.dispatchEvent(new Event('input', {bubbles:true}));
    select.dispatchEvent(new Event('change', {bubbles:true}));
  }

  trigger.addEventListener('click', () => {
    if (panel.hidden) open();
    else close(true);
  });
  trigger.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (panel.hidden) open();
  });
  dropdown.addEventListener('focusout', event => {
    if (!dropdown.contains(event.relatedTarget)) close();
  });
  input.addEventListener('input', event => {
    event.stopPropagation();
    render(input.value);
  });
  input.addEventListener('keydown', event => {
    if (!menuKeys.includes(event.key) || event.isComposing) return;
    event.preventDefault();
    if (event.key === 'Escape') {
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key === 'Enter') {
      choose(active);
      return;
    }
    if (!shown.length) return;
    const next = event.key === 'ArrowDown' ? Math.min(active + 1, shown.length - 1)
      : active < 0 ? shown.length - 1 : Math.max(active - 1, 0);
    setActive(next);
  });

  list.addEventListener('mousedown', event => {
    if (event.target.closest('[role="option"]')) event.preventDefault();
  });
  list.addEventListener('click', event => {
    const row = event.target.closest('[role="option"]');
    if (row) choose(Number(row.dataset.index));
  });

  function sync() {
    trigger.disabled = select.disabled;
    input.disabled = select.disabled;
    if (panel.hidden) updateDisplay();
    else {
      updateDisplay();
      render(input.value, true);
    }
  }
  select.addEventListener('change', sync);
  controls.set(select, sync);
  sync();
}
