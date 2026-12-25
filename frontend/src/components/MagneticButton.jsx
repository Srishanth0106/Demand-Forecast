import React, { useRef, useState, useEffect } from 'react';

export default function MagneticButton({
  children,
  className = '',
  onClick,
  disabled = false,
  type = 'button',
  strength = 0.38,
  glow = true,
  style = {},
  variant = 'default',
  ...props
}) {
  const buttonRef = useRef(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [glowPos, setGlowPos] = useState({ x: 50, y: 50 });
  const [isHovered, setIsHovered] = useState(false);

  const handleMouseMove = (e) => {
    if (disabled || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    
    // Magnetic translation offset from center
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const dx = (e.clientX - centerX) * strength;
    const dy = (e.clientY - centerY) * strength;
    
    // Internal glow spotlight relative to button
    const glowX = ((e.clientX - rect.left) / rect.width) * 100;
    const glowY = ((e.clientY - rect.top) / rect.height) * 100;

    setPosition({ x: dx, y: dy });
    setGlowPos({ x: glowX, y: glowY });
  };

  const handleMouseEnter = () => {
    if (!disabled) setIsHovered(true);
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    setPosition({ x: 0, y: 0 });
  };

  return (
    <button
      ref={buttonRef}
      type={type}
      disabled={disabled}
      onClick={onClick}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative overflow-hidden transition-transform duration-200 ease-out select-none ${className}`}
      style={{
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
        willChange: 'transform',
        ...style
      }}
      {...props}
    >
      {glow && isHovered && (
        <span
          className="pointer-events-none absolute inset-0 transition-opacity duration-300 opacity-100 rounded-[inherit]"
          style={{
            background: `radial-gradient(circle 60px at ${glowPos.x}% ${glowPos.y}%, rgba(255, 255, 255, 0.35), transparent 70%)`
          }}
        />
      )}
      <span
        className="relative z-10 flex items-center justify-center gap-2 transition-transform duration-200 ease-out pointer-events-none"
        style={{
          transform: `translate3d(${position.x * 0.35}px, ${position.y * 0.35}px, 0)`
        }}
      >
        {children}
      </span>
    </button>
  );
}
