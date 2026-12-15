import React, { useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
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
  const boundsRef = useRef(null);
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    const bounds = boundsRef.current;
    const main = document.querySelector('main');
    let frame = 0;
    const check = () => {
      frame = 0;
      if (window.scrollY <= 300) {
        setIsVisible(false);
        return;
      }

      // The fixed wrapper includes the button's slide and hover travel.
      const { left, right, top, bottom } = bounds.getBoundingClientRect();
      const sends = main.querySelectorAll('.send-us-btn, .submit-resume-btn');
      const blocked = Array.from(sends).some((send) => {
        const rect = send.getBoundingClientRect();
        return left < rect.right && right > rect.left && top < rect.bottom && bottom > rect.top;
      });
      setIsVisible(!blocked);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(main);
    observer.observe(bounds);
    check();
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pathname]);

  // Scroll to top smoothly
  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  };

  return (
    <div className="back-to-top-bounds" ref={boundsRef}>
      <button
        type="button"
        className={`back-to-top ${isVisible ? 'visible' : ''}`}
        disabled={!isVisible}
        onClick={scrollToTop}
        aria-label="Back to top"
      >
        <ArrowUpIcon />
      </button>
    </div>
  );
};

export default BackToTop;
