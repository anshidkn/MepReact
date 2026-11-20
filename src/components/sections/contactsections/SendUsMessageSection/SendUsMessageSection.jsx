import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React, { useRef, useState } from 'react';
import { submitContact } from '../../../../shared/api/submissions';
import './SendUsMessageSection.css';

const SendUsMessageSection = ({ 
  image,
  title = "Send Us a Message",
  subtitle = "Fill out the form below and our team will get back to you as soon as possible."
}) => {
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    company: '',
    message: '',
    websiteTrap: ''
  });
  const [status, setStatus] = useState({ state: 'idle', message: '' });
  const retryKey = useRef(crypto.randomUUID());

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ state: 'pending', message: 'Sending your message…' });
    try {
      const receiptId = await submitContact(formData, retryKey.current);
      setStatus({ state: 'success', message: `Message received. Reference: ${receiptId}` });
      retryKey.current = crypto.randomUUID();
      setFormData({ firstName: '', lastName: '', email: '', phone: '', company: '', message: '', websiteTrap: '' });
    } catch (error) {
      setStatus({ state: 'error', message: error.message });
    }
  };

  return (
    <section className="send-us-section">
      <div className="send-us-container">
        {/* Left Image */}
        <div className="send-us-image">
          <ResponsiveImage src={image} alt="Contact us" />
        </div>

        {/* Right Form */}
        <div className="send-us-form-wrapper">
          <h2 className="send-us-title">{title}</h2>
          <p className="send-us-subtitle">{subtitle}</p>
          
          <form className="send-us-form" onSubmit={handleSubmit}>
            <div className="form-trap" aria-hidden="true"><label htmlFor="contact-website">Website</label><input id="contact-website" name="websiteTrap" value={formData.websiteTrap} onChange={handleChange} tabIndex="-1" autoComplete="off" /></div>
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="contact-first-name">First Name *</label>
                <input
                  id="contact-first-name"
                  type="text"
                  name="firstName"
                  placeholder="First Name *"
                  value={formData.firstName}
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="contact-last-name">Last Name *</label>
                <input
                  id="contact-last-name"
                  type="text"
                  name="lastName"
                  placeholder="Last Name *"
                  value={formData.lastName}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="contact-email">Email Address *</label>
                <input
                  id="contact-email"
                  type="email"
                  name="email"
                  placeholder="Email Address *"
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="contact-phone">Phone Number *</label>
                <input
                  id="contact-phone"
                  type="tel"
                  name="phone"
                  placeholder="Phone Number *"
                  value={formData.phone}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group form-group-full">
                <label htmlFor="contact-company">Company Name (Optional)</label>
                <input
                  id="contact-company"
                  type="text"
                  name="company"
                  placeholder="Company Name (Optional)"
                  value={formData.company}
                  onChange={handleChange}
                />
              </div>
            </div>

            <div className="form-group form-group-full">
              <label htmlFor="contact-message">Message *</label>
              <textarea
                id="contact-message"
                name="message"
                placeholder="Write your message"
                value={formData.message}
                onChange={handleChange}
                rows="4"
                required
                minLength="5"
              ></textarea>
            </div>

            <p role="status" aria-live="polite" className={`form-status form-status-${status.state}`}>{status.message}</p>
            <button type="submit" className="send-us-btn" disabled={status.state === 'pending'}>
              {status.state === 'pending' ? 'Sending…' : 'Send'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};

export default SendUsMessageSection;
