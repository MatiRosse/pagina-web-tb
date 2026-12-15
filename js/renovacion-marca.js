(() => {
    const form = document.getElementById('renewal-form');
    const expiry = document.getElementById('expiry');
    const status = document.getElementById('renewal-status');
    const timeline = document.querySelector('.renewal-timeline');

    // Los plazos se miden en meses calendario. Si el día no existe, tomar el último de ese mes.
    function addMonths(date, months) {
        const year = date.getUTCFullYear();
        const month = date.getUTCMonth() + months;
        const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay)));
    }

    const format = date => date.toISOString().slice(0, 10).split('-').reverse().join('/');
    const argentina = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit'
    });

    function update() {
        const deadline = expiry.valueAsDate;
        if (!deadline || !expiry.validity.valid) {
            status.textContent = 'Ingresá una fecha de vencimiento válida para ver los plazos.';
            timeline.hidden = true;
            return;
        }
        const opening = addMonths(deadline, -6);
        const grace = addMonths(deadline, 6);
        const today = new Date(argentina.format(new Date()) + 'T00:00:00Z');
        let message;
        if (today < opening) message = 'Todavía no abrió el plazo de renovación.';
        else if (today <= deadline) message = 'Estás dentro del plazo ordinario de renovación.';
        else if (today <= grace) message = 'Estás en el período de gracia. Todavía podés renovar tu marca.';
        else message = 'El período de gracia habría terminado. Podemos revisar tu registro y evaluar una nueva solicitud.';

        document.getElementById('opening').textContent = format(opening);
        document.getElementById('deadline').textContent = format(deadline);
        document.getElementById('grace').textContent = format(grace);
        timeline.hidden = false;
        status.textContent = message;
    }

    expiry.addEventListener('input', () => {
        timeline.hidden = true;
        status.textContent = '';
    });
    form.addEventListener('submit', event => {
        event.preventDefault();
        update();
    });
    form.hidden = false;
    if (expiry.value) update();
})();
