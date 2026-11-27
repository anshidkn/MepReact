import { backgroundMediaStyle } from '../../../../shared/media/backgroundMediaStyle';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import './HeroSection.css';
import { CmsHeading, useCms, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const HeroSection = ({ sliderImages }) => {
  const cms = useCms();
  const section = useCmsSection('hero');
  const images = cms ? cms.collections['hero-slides'].map((slide) => slide.image) : sliderImages;
  const [currentSlide, setCurrentSlide] = useState(0);
  const hero = useRef(null);
  const dotScroller = useRef(null);
  const activeSlide = images.length ? currentSlide % images.length : 0;
  const prepared = new Set(images.length ? [activeSlide, (activeSlide + 1) % images.length,
    (activeSlide - 1 + images.length) % images.length] : []);

  useEffect(() => {
    const scroller = dotScroller.current;
    const dot = scroller?.children[activeSlide];
    if (scroller && dot && scroller.scrollWidth > scroller.clientWidth) {
      const left = scroller.scrollLeft + dot.getBoundingClientRect().left - scroller.getBoundingClientRect().left
        - (scroller.clientWidth - dot.clientWidth) / 2;
      scroller.scrollTo({ left, behavior: 'instant' });
    }
  }, [activeSlide, images.length]);

  // Auto-slide every 5 seconds
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || images.length < 2) return undefined;
    const interval = setInterval(() => {
      if (document.hidden || hero.current?.contains(document.activeElement)) return;
      setCurrentSlide((prev) => (prev + 1) % images.length);
    }, 5000);

    return () => clearInterval(interval);
  }, [images.length]);

  // Go to next slide
  const nextSlide = useCallback(() => {
    setCurrentSlide((prev) => (prev + 1) % images.length);
  }, [images.length]);

  // Go to previous slide
  const prevSlide = useCallback(() => {
    setCurrentSlide((prev) => (prev - 1 + images.length) % images.length);
  }, [images.length]);

  // Go to specific slide
  const goToSlide = (index) => {
    setCurrentSlide(index);
  };

  if (section && !section.enabled) return null;

  return (
    <section ref={hero} aria-label="Homepage hero carousel" onKeyDown={(event) => {
      if (event.key === 'ArrowRight') { event.preventDefault(); nextSlide(); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); prevSlide(); }
    }} className="home-hero relative min-h-screen flex items-center justify-center text-white text-center overflow-hidden">
      {/* Background Images with Transition */}
      {images.map((image, index) => (
        <div
          key={image?.id || index}
          className={`absolute inset-0 bg-cover bg-center transition-opacity duration-700 ease-in-out ${
            index === activeSlide ? 'opacity-100' : 'opacity-0'
          }`}
          style={prepared.has(index) ? backgroundMediaStyle(image) : undefined}
        >
          <div className="absolute inset-0 bg-black/50"></div>
        </div>
      ))}

      {/* Left Navigation Arrow */}
      <button
        onClick={prevSlide}
        className="hidden md:flex absolute left-4 md:left-8 top-1/2 -translate-y-1/2 w-[44px] h-[44px] items-center justify-center rounded-full bg-black/50 hover:bg-black/70 transition-all z-10 group"
        aria-label="Previous slide"
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          className="text-white group-hover:scale-110 transition-transform"
        >
          <path
            d="M15 19l-7-7 7-7"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {/* Right Navigation Arrow */}
      <button
        onClick={nextSlide}
        className="hidden md:flex absolute right-4 md:right-8 top-1/2 -translate-y-1/2 w-[44px] h-[44px] items-center justify-center rounded-full bg-black/50 hover:bg-black/70 transition-all z-10 group"
        aria-label="Next slide"
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          className="text-white group-hover:scale-110 transition-transform"
        >
          <path
            d="M9 5l7 7-7 7"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {/* Content */}
      <div className="relative z-10 px-4 w-full max-w-[1120px]">
        <h1 className="home-hero-heading font-bold mb-6 text-white">
          {section ? <CmsHeading heading={section.content.heading} /> : <>Transforming Spaces with Reliable,<br />High-Performance MEP Engineering</>}
        </h1>
        <p className="text-base md:text-lg lg:text-xl mb-8 text-white/90 max-w-3xl mx-auto">
          {section?.content.body ?? "Al Masaya Electro Mechanical Company powers the UAE's construction sector with precision-engineered Mechanical, Electrical, Plumbing, Fire Fighting & Low-Current solutions that deliver efficiency, safety, and long-term value."}
        </p>

        {/* CTA Button */}
        {section?.content.action.target ? <Link to={section.content.action.target}
          className="home-hero-action text-white font-semibold rounded-[50px] transition-all duration-300 transform hover:-translate-y-1 hover:shadow-lg hover:opacity-90 active:translate-y-0"
          style={{
            padding: '16px 20px',
            background: 'linear-gradient(135deg, #B20E29 0%, #7E1222 100%)',
          }}
        >
          {section?.content.action.label ?? 'Explore Our Services'}
        </Link> : <button type="button"
          className="home-hero-action text-white font-semibold rounded-[50px] transition-all duration-300 transform hover:-translate-y-1 hover:shadow-lg hover:opacity-90 active:translate-y-0"
          style={{ padding: '16px 20px', background: 'linear-gradient(135deg, #B20E29 0%, #7E1222 100%)' }}
        >{section?.content.action.label ?? 'Explore Our Services'}</button>}
      </div>

      {/* Navigation Dots */}
      <div ref={dotScroller} role="group" aria-label="Select a hero slide" className="home-hero-dots absolute bottom-4 left-1/2 transform -translate-x-1/2 flex z-10">
        {images.map((_, index) => (
          <button
            key={index}
            onClick={() => goToSlide(index)}
            className={`home-hero-dot ${index === activeSlide ? 'active' : ''}`}
            aria-label={`Go to slide ${index + 1}`}
          ><span /></button>
        ))}
      </div>
    </section>
  );
};

export default HeroSection;
