import React from 'react';

// Assets
import contactHeroBg from "../assets/pages_bg.jpg";
import silverShade from "../assets/silver_shade.png";
import sendUsImage from "../assets/send_us.jpg";

// Section Components
import ContactHeroSection from "../components/sections/contactsections/ContactHeroSection";
import ContactIntroSection from "../components/sections/contactsections/ContactIntroSection";
import WeHereToHelpSection from "../components/sections/contactsections/WeHereToHelpSection";
import SendUsMessageSection from "../components/sections/contactsections/SendUsMessageSection";

const ContactUs = () => {
  return (
    <div className="contact-page">
      {/* Hero Section */}
      <ContactHeroSection 
        backgroundImage={contactHeroBg}
        title="CONTACT US"
      />

      {/* Intro Section */}
      <ContactIntroSection />

      {/* We're Here to Help Section */}
      <WeHereToHelpSection 
       backgroundImage={silverShade}
      />

      {/* Send Us a Message Section */}
      <SendUsMessageSection 
        image={sendUsImage}
      />
    </div>
  );
};

export default ContactUs;
