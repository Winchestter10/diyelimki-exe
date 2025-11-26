document.addEventListener('DOMContentLoaded', () => {
    const wheel = document.getElementById('wheel');
    const arrow = document.createElement('div');
    arrow.className = 'arrow';
    arrow.style.position = 'absolute';
    arrow.style.width = '0';
    arrow.style.height = '0';
    arrow.style.borderLeft = '10px solid transparent';
    arrow.style.borderRight = '10px solid transparent';
    arrow.style.borderBottom = '10px solid #ff0000'; // Arrow color
    arrow.style.top = '50%';
    arrow.style.left = '50%';
    arrow.style.transform = 'translate(-50%, -100%)'; // Position above the wheel
    wheel.appendChild(arrow);

    const penalties = ["10 squat yap", "1 dakika şarkı söyle", "5 şınav yap", "Bir yudum iç", "Komik bir hikaye anlat", "1 dakika dans et"];
    let spinning = false;
    let lastSelectedIndex = null;

    function renderWheel() {
        const len = penalties.length;
        const colors = ['#FF6B6B', '#FFD93D', '#6BCB77', '#4D96FF', '#9B7CFF', '#FF9F1C'];
        const sector = 360 / len;
        const stops = penalties.map((p, i) => {
            const from = i * sector;
            const to = (i + 1) * sector;
            return `${colors[i % colors.length]} ${from}deg ${to}deg`;
        }).join(', ');
        wheel.style.background = `conic-gradient(${stops})`;
    }

    function spinWheel() {
        if (spinning) return;
        spinning = true;
        const len = penalties.length;
        const spins = Math.floor(Math.random() * 3) + 4;
        const targetIndex = Math.floor(Math.random() * len);
        const sector = 360 / len;
        const sectorStart = targetIndex * sector;
        const innerOffset = Math.random() * sector;
        const rand = sectorStart + innerOffset;
        const total = spins * 360 + rand;

        wheel.style.transition = 'transform 4s cubic-bezier(.33,1,.68,1)';
        wheel.style.transform = `rotate(${total}deg)`;

        wheel.addEventListener('transitionend', function onEnd() {
            wheel.removeEventListener('transitionend', onEnd);
            lastSelectedIndex = targetIndex;
            const finalAngle = total % 360;
            wheel.style.transition = 'none';
            wheel.style.transform = `rotate(${finalAngle}deg)`;
            updateArrowPosition(finalAngle);
            spinning = false;
        });
    }

    function updateArrowPosition(angle) {
        const len = penalties.length;
        const sector = 360 / len;
        const selectedAngle = (angle + (sector / 2)) % 360; // Center the arrow on the selected penalty
        const arrowRotation = selectedAngle - 90; // Adjust for the arrow's position
        arrow.style.transform = `translate(-50%, -100%) rotate(${arrowRotation}deg)`;
    }

    document.getElementById('penaltyBtn').addEventListener('click', spinWheel);
    renderWheel();
});