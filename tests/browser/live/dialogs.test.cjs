const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('static/live/dialogs.js', 'utf8');

function controller() {
  const context = {
    document: {
      createElement: () => ({setAttribute(name, value) { this[name] = value; }})
    }
  };
  vm.runInNewContext(source, context);
  return context.LiveDialogs;
}

test('a reused dialog keeps the existing frame and its visible header', () => {
  const frame = {header: {hidden: false}};
  const dialog = {liveFrame: frame};
  assert.equal(controller().standardize(dialog), frame);
  assert.equal(frame.header.hidden, false);
});

test('moving an action into the fixed footer preserves its form association', () => {
  const submit = {
    setAttribute(name, value) { this[name] = value; },
    classList: {add() {}}
  };
  const form = {id: '', querySelectorAll: () => [submit]};
  const footer = {
    hidden: true,
    replaceChildren(...items) { this.items = items; }
  };
  const dialogs = controller();
  dialogs.formActions({footer}, form);
  assert.ok(form.id);
  assert.equal(submit.form, form.id);
  assert.equal(footer.items[0], submit);
  assert.equal(footer.hidden, false);
  dialogs.actions({footer}, []);
  assert.equal(footer.hidden, true);
});

test('searching a layer selector preserves the selected value and restores all options', () => {
  const options = Array.from({length: 200}, (_, index) => ({
    value: 'public.layer_' + index,
    textContent: 'layer_' + index
  }));
  const select = {
    options,
    value: 'public.layer_1',
    before(input) { this.search = input; },
    replaceChildren(...items) { this.options = items; }
  };
  controller().searchableSelect(select);
  select.search.value = 'layer_199';
  select.search.oninput();
  assert.equal(select.options.length, 2);
  assert.equal(select.value, 'public.layer_1');
  select.search.value = '';
  select.search.oninput();
  assert.equal(select.options.length, 200);
});
