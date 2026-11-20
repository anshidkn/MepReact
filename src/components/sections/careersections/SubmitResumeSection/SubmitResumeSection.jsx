import { optimizedImageUrl } from '../../../../shared/media/variants';
import ResponsiveImage from '../../../../shared/media/ResponsiveImage';
import React, { useRef, useState } from 'react';
import { submitCareer } from '../../../../shared/api/submissions';
import './SubmitResumeSection.css';

const SubmitResumeSection = ({ 
  image,
  backgroundImage,
  title = "Submit Your Resume"
}) => {
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    expertise: '',
    experience: '',
    resume: null,
    message: '',
    websiteTrap: ''
  });

  const [fileName, setFileName] = useState('');
  const [status, setStatus] = useState({ state: 'idle', message: '' });
  const [progress, setProgress] = useState(0);
  const retryKey = useRef(crypto.randomUUID());

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setFormData(prev => ({
        ...prev,
        resume: file
      }));
      setFileName(file.name);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const formElement = e.currentTarget;
    if (!formData.resume) {
      setStatus({ state: 'error', message: 'Please choose a resume file.' });
      return;
    }
    setStatus({ state: 'pending', message: 'Uploading your resume…' });
    setProgress(0);
    try {
      const receiptId = await submitCareer(formData, retryKey.current, setProgress);
      setStatus({ state: 'success', message: `Application received. Reference: ${receiptId}` });
      retryKey.current = crypto.randomUUID();
      setFormData({ firstName: '', lastName: '', email: '', phone: '', expertise: '', experience: '', resume: null, message: '', websiteTrap: '' });
      setFileName('');
      formElement.reset();
    } catch (error) {
      setStatus({ state: 'error', message: error.message });
    }
  };

  return (
    <section 
      className="submit-resume-section"
      style={backgroundImage ? { backgroundImage: `url(${optimizedImageUrl(backgroundImage)})` } : {}}
    >
      <div className="submit-resume-container">
        {/* Left Image */}
        <div className="submit-resume-image">
          <ResponsiveImage src={image} alt="Join our team" />
        </div>

        {/* Right Form */}
        <div className="submit-resume-form-wrapper">
          <h2 className="submit-resume-title">{title}</h2>
          
          <form className="submit-resume-form" onSubmit={handleSubmit}>
            <div className="form-trap" aria-hidden="true"><label htmlFor="career-website">Website</label><input id="career-website" name="websiteTrap" value={formData.websiteTrap} onChange={handleChange} tabIndex="-1" autoComplete="off" /></div>
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="career-first-name">First Name *</label>
                <input
                  id="career-first-name"
                  type="text"
                  name="firstName"
                  placeholder="First Name *"
                  value={formData.firstName}
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="career-last-name">Last Name *</label>
                <input
                  id="career-last-name"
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
                <label htmlFor="career-email">Email Address *</label>
                <input
                  id="career-email"
                  type="email"
                  name="email"
                  placeholder="Email Address *"
                  value={formData.email}
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="career-phone">Phone Number *</label>
                <input
                  id="career-phone"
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
              <div className="form-group">
                <label htmlFor="career-expertise">Area of Expertise</label>
                <input
                  id="career-expertise"
                  type="text"
                  name="expertise"
                  placeholder="Area of Expertise"
                  value={formData.expertise}
                  onChange={handleChange}
                />
              </div>
              <div className="form-group">
                <label htmlFor="career-experience">Years of Experience</label>
                <input
                  id="career-experience"
                  type="text"
                  name="experience"
                  placeholder="Years of Experience"
                  value={formData.experience}
                  onChange={handleChange}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group form-group-file">
                <div className="file-input-wrapper">
                  <input
                    aria-label="Selected resume file"
                    type="text"
                    placeholder="Upload your resume *"
                    value={fileName}
                    readOnly
                    className="file-display"
                  />
                  <label htmlFor="career-resume" className="file-browse-btn">Browse</label>
                  <input id="career-resume" className="resume-file-input" type="file" name="resume" accept=".pdf,.doc,.docx" onChange={handleFileChange} aria-label="Upload your resume" />
                </div>
              </div>
            </div>

            <div className="form-group form-group-full">
              <label htmlFor="career-message">Message (Optional)</label>
              <textarea
                id="career-message"
                name="message"
                placeholder="Write your message"
                value={formData.message}
                onChange={handleChange}
                rows="4"
              ></textarea>
            </div>

            <p role="status" aria-live="polite" className={`form-status form-status-${status.state}`}>{status.message}{status.state === 'pending' && progress > 0 ? ` ${progress}%` : ''}</p>
            <button type="submit" className="submit-resume-btn" disabled={status.state === 'pending'}>
              {status.state === 'pending' ? 'Uploading…' : 'Send'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};

export default SubmitResumeSection;
