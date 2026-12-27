// Keep the form usable when scripting is unavailable. Never overwrite a firm's message.
(() => {
    const form = document.querySelector('#associate-contact [data-trademark-form]');
    if (!form) return;
    const service = form.elements.namedItem('service');
    const scope = form.elements.namedItem('requested_scope');
    if (!service || !scope) return;
    const initial = scope.placeholder;
    const updateHint = () => {
        scope.placeholder = service.selectedOptions[0]?.dataset.example || initial;
    };
    service.addEventListener('change', updateHint);
    form.addEventListener('reset', () => { scope.placeholder = initial; });
    document.querySelectorAll('[data-associate-service]').forEach(link => {
        link.addEventListener('click', event => {
            if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.defaultPrevented) return;
            const key = link.dataset.associateService;
            const option = [...service.options].find(item => item.dataset.key === key);
            if (!option) return;
            service.selectedIndex = option.index;
            updateHint();
        });
    });
    updateHint();
})();
