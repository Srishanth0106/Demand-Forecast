import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Global magnetic button effect
document.addEventListener('mousemove', (e) => {
  const target = e.target.closest('.btn-primary, .btn-secondary, .magnetic-button');
  
  // Reset all other magnetic buttons
  document.querySelectorAll('.btn-primary, .btn-secondary, .magnetic-button').forEach(btn => {
    if (btn !== target) {
      btn.style.transform = '';
    }
  });

  if (target) {
    const rect = target.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    // magnetic pull strength (10 = 10% pull)
    const pullX = x * 0.15;
    const pullY = y * 0.15;
    
    target.style.transform = `translate(${pullX}px, ${pullY}px) scale(1.02)`;
  }
});

document.addEventListener('mouseout', (e) => {
  const target = e.target.closest('.btn-primary, .btn-secondary, .magnetic-button');
  if (target) {
    target.style.transform = '';
  }
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
