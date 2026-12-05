import { backgroundMediaStyle } from '../../../../shared/media/backgroundMediaStyle';
import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React, { useEffect, useRef, useState } from 'react';
import './ProjectsDetailSections.css';
import { CmsHeading, useCmsSection } from '../../../../features/publicCms/CmsRoute';
import { meaningfulAlt } from '../../../../shared/media/altText';

const ProjectDetailGallery = ({ images = [], projectTitle, backgroundImage }) => {
  const section = useCmsSection('gallery');
  const [currentImage, setCurrentImage] = useState(null);
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const closeButtonRef = useRef(null);
  const visibleImages = images;

  const closeLightbox = () => {
    setCurrentImage(null);
    openerRef.current?.focus();
  };

  useEffect(() => {
    if (currentImage === null) return undefined;
    closeButtonRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setCurrentImage(null);
        openerRef.current?.focus();
      } else if (event.key === 'ArrowLeft') {
        setCurrentImage((index) => (index + visibleImages.length - 1) % visibleImages.length);
      } else if (event.key === 'ArrowRight') {
        setCurrentImage((index) => (index + 1) % visibleImages.length);
      } else if (event.key === 'Tab') {
        const controls = [...dialogRef.current.querySelectorAll('button')];
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentImage, visibleImages.length]);

  const openLightbox = (index, event) => {
    openerRef.current = event.currentTarget;
    setCurrentImage(index);
  };

  if (section && !section.enabled) return null;
  return (
    <section className="project-detail-gallery" style={backgroundMediaStyle(section ? section.media.background : backgroundImage)}>
      <div className="project-detail-gallery-container">
        <h2 className="gallery-title">{section ? <CmsHeading heading={section.content.heading} emphasisClass="gallery-title-red" /> : <>Project <span className="gallery-title-red">Gallery</span></>}</h2>
        <div className="gallery-grid">
          {visibleImages.map((image, index) => (
            <button type="button" key={`${typeof image === 'string' ? image : image.id}-${index}`} className={`gallery-item gallery-item-${index + 1}`} onClick={(event) => openLightbox(index, event)} aria-label={`Open ${projectTitle} gallery image ${index + 1}`}>
              <ResponsiveImage src={image} alt={meaningfulAlt(typeof image === 'string' ? null : image.alt, `${projectTitle} - Image ${index + 1}`)} loading="lazy" />
              <span className="gallery-item-overlay" aria-hidden="true"><span className="gallery-zoom-icon">+</span></span>
            </button>
          ))}
        </div>
      </div>
      {currentImage !== null && visibleImages[currentImage] && (
        <div className="gallery-lightbox" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeLightbox(); }}>
          <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={`${projectTitle} gallery`} className="gallery-lightbox-dialog">
            <button ref={closeButtonRef} type="button" className="lightbox-close" onClick={closeLightbox} aria-label="Close gallery">×</button>
            <button type="button" className="lightbox-nav lightbox-prev" onClick={() => setCurrentImage((index) => (index + visibleImages.length - 1) % visibleImages.length)} aria-label="Previous image">‹</button>
            <div className="lightbox-content">
              <ResponsiveImage src={visibleImages[currentImage]} alt={meaningfulAlt(typeof visibleImages[currentImage] === 'string' ? null : visibleImages[currentImage].alt, `${projectTitle} - Image ${currentImage + 1}`)} />
              <div className="lightbox-counter" aria-live="polite">{currentImage + 1} / {visibleImages.length}</div>
            </div>
            <button type="button" className="lightbox-nav lightbox-next" onClick={() => setCurrentImage((index) => (index + 1) % visibleImages.length)} aria-label="Next image">›</button>
          </div>
        </div>
      )}
    </section>
  );
};

export default ProjectDetailGallery;
