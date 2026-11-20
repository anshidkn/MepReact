// Approved v1.0.1 editorial fallback for older form-section drafts.
// Requiredness, file policy and server validation remain fixed in code.
const field = (label, placeholder) => ({ label, placeholder, helpText: null });

const contact = {
  fields: {
    firstName: field('First Name *', 'First Name *'),
    lastName: field('Last Name *', 'Last Name *'),
    email: field('Email Address *', 'Email Address *'),
    phone: field('Phone Number *', 'Phone Number *'),
    company: field('Company Name (Optional)', 'Company Name (Optional)'),
    message: field('Message *', 'Write your message'),
  },
  submitButtonLabel: 'Send',
};

const careers = {
  fields: {
    firstName: field('First Name *', 'First Name *'),
    lastName: field('Last Name *', 'Last Name *'),
    email: field('Email Address *', 'Email Address *'),
    phone: field('Phone Number *', 'Phone Number *'),
    expertise: field('Area of Expertise', 'Area of Expertise'),
    experience: field('Years of Experience', 'Years of Experience'),
    resume: field('Upload your resume', 'Upload your resume *'),
    message: field('Message (Optional)', 'Write your message'),
  },
  browseButtonLabel: 'Browse',
  selectedFileLabel: 'Selected resume file',
  submitButtonLabel: 'Send',
};

export const approvedFormCopy = Object.freeze({ contact, careers });

export function withFormCopy(endpoint, data) {
  const form = endpoint === '/pages/contact/sections/send_message' ? contact : endpoint === '/pages/careers/sections/submit_resume' ? careers : null;
  if (!form || !data?.content || data.content.formCopy) return data;
  return { ...data, content: { ...data.content, formCopy: structuredClone(form) } };
}
