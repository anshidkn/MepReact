import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { submitContact } from '../../../../shared/api/submissions';
import './SendUsMessageSection.css';
import { CmsHeading, FieldHelp, fieldCopy, useCmsSection } from '../../../../features/publicCms/CmsRoute';

const emptyForm = { firstName: '', lastName: '', email: '', phone: '', company: '', message: '', websiteTrap: '' };
const visibleFields = ['firstName', 'lastName', 'email', 'phone', 'company', 'message'];

const SendUsMessageSection = ({ 
  image,
  title = "Send Us a Message",
  subtitle = "Fill out the form below and our team will get back to you as soon as possible."
}) => {
  const section = useCmsSection('send_message');
  const copy = section?.content.formCopy;
  const [formData, setFormData] = useState(emptyForm);
  const [status, setStatus] = useState({ state: 'idle', message: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const formRef = useRef(null);
  const focusField = useRef(null);
  const inFlight = useRef(false);
  const retryKeys = useRef(new Map());

  useLayoutEffect(() => {
    if (!focusField.current) return;
    formRef.current?.elements.namedItem(focusField.current)?.focus();
    focusField.current = null;
  }, [fieldErrors]);

  const errorId = (name) => `contact-${name}-error`;
  const fieldProps = (name) => ({
    readOnly: status.state === 'pending',
    'aria-invalid': fieldErrors[name] ? true : undefined,
    'aria-describedby': fieldErrors[name] ? errorId(name) : undefined,
  });
  const fieldError = (name) => fieldErrors[name]
    && <small className="contact-field-error" id={errorId(name)}>{fieldErrors[name]}</small>;

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (inFlight.current) return;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    if (fieldErrors[name]) setFieldErrors((previous) => ({ ...previous, [name]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    const payload = JSON.stringify(formData);
    if (!retryKeys.current.has(payload)) retryKeys.current.set(payload, crypto.randomUUID());
    const key = retryKeys.current.get(payload);
    setFieldErrors({});
    setStatus({ state: 'pending', message: 'Sending your message…' });
    try {
      const receiptId = await submitContact(formData, key);
      setStatus({ state: 'success', message: `Message received. Reference: ${receiptId}` });
      retryKeys.current.clear();
      setFormData(emptyForm);
    } catch (error) {
      const mapped = {};
      const summary = [error.message];
      if (error.status === 400) {
        for (const [name, messages] of Object.entries(error.fields)) {
          if (!Array.isArray(messages)) continue;
          const message = messages.filter((item) => typeof item === 'string' && item.trim()).join(' ');
          if (!message) continue;
          if (visibleFields.includes(name)) mapped[name] = message;
          else summary.push(message);
        }
        focusField.current = visibleFields.find((name) => mapped[name]);
      }
      setFieldErrors(mapped);
      setStatus({ state: 'error', message: summary.join(' ') });
    } finally {
      inFlight.current = false;
    }
  };

  if (section && !section.enabled) return null;
  return (
    <section className="send-us-section">
      <div className="send-us-container">
        {/* Left Image */}
        <div className="send-us-image">
          <ResponsiveImage src={section ? section.media.primary : image} alt={section?.media.primary.alt ?? 'Contact us'} />
        </div>

        {/* Right Form */}
        <div className="send-us-form-wrapper">
          <h2 className="send-us-title">{section ? <CmsHeading heading={section.content.heading} /> : title}</h2>
          <p className="send-us-subtitle">{section?.content.body ?? subtitle}</p>
          
          <form ref={formRef} className="send-us-form" onSubmit={handleSubmit}>
            <div className="form-trap" aria-hidden="true"><label htmlFor="contact-website">Website</label><input id="contact-website" name="websiteTrap" value={formData.websiteTrap} onChange={handleChange} tabIndex="-1" autoComplete="off" /></div>
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="contact-first-name">{fieldCopy(copy, 'firstName', 'label', 'First Name *')}</label>
                <input
                  id="contact-first-name"
                  type="text"
                  name="firstName"
                  {...fieldProps('firstName')}
                  placeholder={fieldCopy(copy, 'firstName', 'placeholder', 'First Name *')}
                  value={formData.firstName}
                  onChange={handleChange}
                  required
                />
                <FieldHelp copy={copy} name="firstName" />
                {fieldError('firstName')}
              </div>
              <div className="form-group">
                <label htmlFor="contact-last-name">{fieldCopy(copy, 'lastName', 'label', 'Last Name *')}</label>
                <input
                  id="contact-last-name"
                  type="text"
                  name="lastName"
                  {...fieldProps('lastName')}
                  placeholder={fieldCopy(copy, 'lastName', 'placeholder', 'Last Name *')}
                  value={formData.lastName}
                  onChange={handleChange}
                  required
                />
                <FieldHelp copy={copy} name="lastName" />
                {fieldError('lastName')}
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="contact-email">{fieldCopy(copy, 'email', 'label', 'Email Address *')}</label>
                <input
                  id="contact-email"
                  type="email"
                  name="email"
                  {...fieldProps('email')}
                  placeholder={fieldCopy(copy, 'email', 'placeholder', 'Email Address *')}
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
                <FieldHelp copy={copy} name="email" />
                {fieldError('email')}
              </div>
              <div className="form-group">
                <label htmlFor="contact-phone">{fieldCopy(copy, 'phone', 'label', 'Phone Number *')}</label>
                <input
                  id="contact-phone"
                  type="tel"
                  name="phone"
                  {...fieldProps('phone')}
                  placeholder={fieldCopy(copy, 'phone', 'placeholder', 'Phone Number *')}
                  value={formData.phone}
                  onChange={handleChange}
                  required
                />
                <FieldHelp copy={copy} name="phone" />
                {fieldError('phone')}
              </div>
            </div>

            <div className="form-row">
              <div className="form-group form-group-full">
                <label htmlFor="contact-company">{fieldCopy(copy, 'company', 'label', 'Company Name (Optional)')}</label>
                <input
                  id="contact-company"
                  type="text"
                  name="company"
                  {...fieldProps('company')}
                  placeholder={fieldCopy(copy, 'company', 'placeholder', 'Company Name (Optional)')}
                  value={formData.company}
                  onChange={handleChange}
                />
                <FieldHelp copy={copy} name="company" />
                {fieldError('company')}
              </div>
            </div>

            <div className="form-group form-group-full">
              <label htmlFor="contact-message">{fieldCopy(copy, 'message', 'label', 'Message *')}</label>
              <textarea
                id="contact-message"
                name="message"
                {...fieldProps('message')}
                placeholder={fieldCopy(copy, 'message', 'placeholder', 'Write your message')}
                value={formData.message}
                onChange={handleChange}
                rows="4"
                required
                minLength="5"
              ></textarea>
              <FieldHelp copy={copy} name="message" />
              {fieldError('message')}
            </div>

            <p role="status" aria-live="polite" className={`form-status form-status-${status.state}`}>{status.message}</p>
            <button type="submit" className="send-us-btn" disabled={status.state === 'pending'}>
              {status.state === 'pending' ? 'Sending…' : copy?.submitButtonLabel ?? 'Send'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};

export default SendUsMessageSection;
