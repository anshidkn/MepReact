import React, { useEffect, useRef, useState } from 'react';
import './BackToTop.css';

// Arrow Up Icon
const ArrowUpIcon = () => (
  <svg 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2.5" 
    strokeLinecap="round" 
    strokeLinejoin="round"
  >
    <path d="M12 19V5M5 12l7-7 7 7" />
  </svg>
);

const BackToTop = () => {
  const [isVisible, setIsVisible] = useState(false);
  const buttonRef = useRef(null);

  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const control = buttonRef.current;
      let blocked = false;
      if (control) {
        // Measure the control's fixed layout box from its CSS offsets, never
        // from getBoundingClientRect: the hidden state's translateY(20px)
        // reveal animation shifts that rect and would make the collision test
        // oscillate at the boundary (one scroll pixel flipping visibility).
        const styles = getComputedStyle(control);
        const size = control.offsetWidth;
        const c = {
          left: window.innerWidth - parseFloat(styles.right) - size,
          right: window.innerWidth - parseFloat(styles.right),
          top: window.innerHeight - parseFloat(styles.bottom) - control.offsetHeight,
          bottom: window.innerHeight - parseFloat(styles.bottom),
        };
        for (const send of document.querySelectorAll('.send-us-btn, .submit-resume-btn')) {
          const s = send.getBoundingClientRect();
          if (Math.min(c.right, s.right) > Math.max(c.left, s.left)
            && Math.min(c.bottom, s.bottom) > Math.max(c.top, s.top)) {
            blocked = true;
            break;
          }
        }
      }
      // The owner-approved Send buttons sit flush with the form content edge,
      // which the fixed control would cover at some scroll positions. The
      // control yields (hides) for exactly as long as it would overlap one.
      setIsVisible(window.scrollY > 300 && !blocked);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    check();
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  // Scroll to top smoothly
  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  };

  return (
    <button
      ref={buttonRef}
      className={`back-to-top ${isVisible ? 'visible' : ''}`}
      onClick={scrollToTop}
      aria-label="Back to top"
    >
      <ArrowUpIcon />
    </button>
  );
};

export default BackToTop;
