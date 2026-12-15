const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../js/renovacion-marca.js'), 'utf8');

function calculator(now) {
    class Clock extends Date {
        constructor(...args) { super(...(args.length ? args : [now])); }
    }
    const fields = {};
    const document = {
        getElementById(id) {
            return fields[id] ??= {
                addEventListener(event, callback) { this[event] = callback; }
            };
        },
        querySelector: selector => document.getElementById(selector)
    };
    vm.runInNewContext(source, { document, Date: Clock, Intl });
    const form = fields['renewal-form'];
    assert.equal(form.hidden, false);
    return value => {
        fields.expiry.valueAsDate = value ? new Date(value) : null;
        fields.expiry.validity = { valid: Boolean(value) };
        fields.expiry.input();
        assert.equal(fields['.renewal-timeline'].hidden, true);
        form.submit({ preventDefault() {} });
        assert.equal(fields['.renewal-timeline'].hidden, !value);
        return {
            dates: ['opening', 'deadline', 'grace'].map(id => fields[id].textContent),
            status: fields['renewal-status'].textContent
        };
    };
}

test('Plazos de renovación inclusivos según la fecha argentina', () => {
    for (const [now, message] of [
        ['2026-09-15T02:59:59Z', /Todavía no/],
        ['2026-09-15T03:00:00Z', /plazo ordinario/],
        ['2027-03-16T02:59:59Z', /plazo ordinario/],
        ['2027-03-16T03:00:00Z', /período de gracia.*podés renovar/],
        ['2027-09-16T02:59:59Z', /período de gracia.*podés renovar/],
        ['2027-09-16T03:00:00Z', /habría terminado/]
    ]) {
        const result = calculator(now)('2027-03-15');
        assert.match(result.status, message);
        assert.deepEqual(result.dates, ['15/09/2026', '15/03/2027', '15/09/2027']);
    }
});

test('Fin de mes, febrero bisiesto, cambio de fecha y campo vacío', () => {
    const calculate = calculator('2026-12-14T18:00:00Z');
    assert.deepEqual(calculate('2027-08-31').dates, ['28/02/2027', '31/08/2027', '29/02/2028']);
    assert.deepEqual(calculate('2028-02-29').dates, ['29/08/2027', '29/02/2028', '29/08/2028']);
    assert.deepEqual(calculate('2027-03-31').dates, ['30/09/2026', '31/03/2027', '30/09/2027']);
    assert.match(calculate('').status, /fecha de vencimiento válida/);
});
