import { Window } from './Window';
import { LegalEmail, LegalFooter, WinRef } from './legal';

/** Terms of Service window (/terms). Keep the path stable: it's the ToS link
 *  for the Google OAuth consent screen. */
export function TermsWindow() {
  const mail = <LegalEmail />;
  return (
    <Window
      winKey="terms"
      seoTitle="Terms of Service"
      seoDescription="Terms governing use of lilmnstr.com, its scheduling, educational and AI-assisted apps."
    >
      <div className="winbody body legal">
        <h1 className="px">Terms of Service</h1>
        <dl className="legalmeta ui">
          <dt>Website</dt>
          <dd>
            <a href="https://lilmnstr.com">lilmnstr.com</a>
          </dd>
          <dt>Owner and Operator</dt>
          <dd>Lily Morningstar</dd>
          <dt>Effective Date</dt>
          <dd>December 9, 2026</dd>
          <dt>Last Updated</dt>
          <dd>December 13, 2026</dd>
          <dt>Contact</dt>
          <dd>{mail}</dd>
        </dl>

        <h2>1. Introduction and Acceptance of Terms</h2>
        <p>
          Welcome to lilmnstr.com, a personal website independently owned and operated by Lily
          Morningstar.
        </p>
        <p>
          These Terms of Service (&ldquo;Terms&rdquo;) govern your access to and use of
          lilmnstr.com, including its associated subdomains, web applications, appointment
          scheduling services, educational resources, artificial intelligence tools, and related
          services (collectively, the &ldquo;Services&rdquo;).
        </p>
        <p>
          By accessing or using the Services after receiving notice of these Terms, you agree to be
          bound by them. If you do not agree with these Terms, you should discontinue using the
          Services.
        </p>

        <h2>2. Description of Services</h2>
        <p>
          Lilmnstr.com provides access to various personal, professional, and educational services,
          including but not limited to:
        </p>
        <ul>
          <li>Appointment scheduling and professional communication.</li>
          <li>Educational resources and instructional materials.</li>
          <li>Web-based educational applications.</li>
          <li>Artificial intelligence-assisted educational tools.</li>
          <li>Professional development resources.</li>
          <li>Experimental applications and technology demonstrations.</li>
          <li>Links to external educational and professional resources.</li>
        </ul>
        <p>Services may be modified, expanded, restricted, suspended, or discontinued at any time.</p>

        <h2>3. Independent Operation and Institutional Affiliation</h2>
        <p>Lilmnstr.com is an independently operated personal website.</p>
        <p>
          Unless explicitly stated otherwise, the website and its associated applications are not
          official services, platforms, or publications of any college, university, employer,
          government agency, or other affiliated organization.
        </p>
        <p>
          The views, materials, applications, and resources provided through this website do not
          necessarily represent the policies, opinions, or positions of any institution or
          organization with which the website operator may be affiliated.
        </p>
        <p>
          Use of the Services does not establish an official academic, employment, contractual, or
          institutional relationship.
        </p>

        <h2>4. Eligibility</h2>
        <p>
          The Services are intended for a general audience, including educators, students,
          professionals, and individuals interested in educational and technological resources.
        </p>
        <p>The Services are not specifically directed toward children under the age of 13.</p>
        <p>
          Individuals under the age of 18 should obtain appropriate permission from a parent or
          legal guardian before using Services that require authentication or the submission of
          personal information.
        </p>
        <p>
          Users must have the legal capacity or appropriate authorization to agree to these Terms.
        </p>

        <h2>5. User Authentication</h2>
        <p>
          Certain Services may require authentication through Google Sign-In or another supported
          authentication provider.
        </p>
        <p>By authenticating through a third-party provider, you agree to:</p>
        <ul>
          <li>Provide accurate account information.</li>
          <li>Maintain the security of your authentication credentials.</li>
          <li>Use only accounts you are authorized to access.</li>
          <li>Notify the website operator of suspected unauthorized access or security incidents.</li>
          <li>Comply with the applicable terms and policies of the authentication provider.</li>
        </ul>
        <p>Lilmnstr.com does not request or independently store your Google account password.</p>
        <p>
          Access to third-party account information is limited to permissions authorized by the
          user and necessary for the relevant application functionality.
        </p>

        <h2>6. Appointment Scheduling</h2>
        <p>
          Lilmnstr.com provides appointment scheduling functionality for personal, educational, and
          professional communication.
        </p>
        <p>By scheduling an appointment, you agree to:</p>
        <ul>
          <li>Provide accurate contact information.</li>
          <li>Select an appropriate appointment time and purpose.</li>
          <li>Attend scheduled appointments on time.</li>
          <li>Cancel or reschedule appointments when you are unable to attend.</li>
          <li>Use the scheduling system only for legitimate purposes.</li>
        </ul>
        <p>
          Submitting an appointment request does not guarantee availability or establish a
          professional services agreement.
        </p>
        <p>
          The website operator reserves the right to decline, cancel, or reschedule appointments
          when necessary.
        </p>
        <p>
          The scheduling application retains names and contact information for scheduling and
          communication purposes, as described in the <WinRef winKey="privacy">Privacy Policy</WinRef>.
        </p>

        <h2>7. Acceptable Use</h2>
        <p>
          Users agree to use the Services responsibly, ethically, and in accordance with applicable
          laws.
        </p>
        <p>Users must not:</p>
        <ul>
          <li>Engage in unlawful, fraudulent, or deceptive activities.</li>
          <li>Submit malicious software or intentionally harmful content.</li>
          <li>Attempt to gain unauthorized access to systems, accounts, applications, or data.</li>
          <li>Circumvent authentication mechanisms or security controls.</li>
          <li>Interfere with the availability, integrity, or normal operation of the Services.</li>
          <li>
            Conduct unauthorized vulnerability scanning, penetration testing, or security
            assessments against the website or its infrastructure.
          </li>
          <li>Use automated tools to abuse, overload, or disrupt Services.</li>
          <li>Impersonate another individual or organization.</li>
          <li>Violate intellectual property or privacy rights.</li>
          <li>Use the Services to harass, threaten, exploit, or harm others.</li>
          <li>Abuse third-party APIs, authentication services, or AI-powered functionality.</li>
        </ul>
        <p>
          Security research or testing against lilmnstr.com and its associated infrastructure
          requires prior written authorization.
        </p>

        <h2>8. Educational and Cybersecurity Resources</h2>
        <p>
          Educational materials provided through lilmnstr.com are intended for informational,
          instructional, research, and professional development purposes.
        </p>
        <p>
          Certain resources may address cybersecurity, ethical hacking, digital forensics,
          vulnerability assessment, artificial intelligence, programming, or other technical
          subjects.
        </p>
        <p>Users acknowledge that:</p>
        <ul>
          <li>
            Technical demonstrations are intended for authorized educational and research
            environments.
          </li>
          <li>
            Cybersecurity techniques must only be applied to systems for which the user has
            appropriate authorization.
          </li>
          <li>
            Educational examples do not constitute permission to access, test, modify, or interfere
            with third-party systems.
          </li>
          <li>
            Users are responsible for understanding and complying with applicable laws and
            professional ethical standards.
          </li>
        </ul>
        <p>
          The website operator does not authorize, encourage, or endorse unlawful or unauthorized
          activities.
        </p>

        <h2>9. Artificial Intelligence Services</h2>
        <p>
          Certain applications may incorporate artificial intelligence functionality through
          third-party providers, including Anthropic&rsquo;s Claude API and Cloudflare Workers AI.
        </p>
        <p>By using AI-enabled Services, you acknowledge that:</p>
        <ul>
          <li>
            Information submitted to AI-enabled features may be transmitted to third-party AI
            providers for processing.
          </li>
          <li>
            AI-generated responses may contain inaccuracies, incomplete information, outdated
            information, or misleading results.
          </li>
          <li>AI-generated content should be independently reviewed and verified.</li>
          <li>
            AI-generated content does not constitute professional, legal, medical, financial, or
            other regulated advice.
          </li>
          <li>
            AI-generated materials should not replace independent judgment, academic research, or
            professional expertise.
          </li>
          <li>
            Users remain responsible for how they use, modify, distribute, or rely upon
            AI-generated content.
          </li>
        </ul>
        <p>
          Users must not submit confidential information, protected educational records, sensitive
          personal information, authentication credentials, or proprietary materials without
          appropriate authorization.
        </p>
        <p>
          Use of AI-enabled Services is also subject to applicable third-party terms, usage
          policies, and technical limitations.
        </p>
        <p>
          The website&rsquo;s &ldquo;Skynet&rdquo; chatbot is a humorous, intentionally sarcastic AI
          persona provided for entertainment and general information about this website. Its name
          and personality are a parody; it is not affiliated with or endorsed by any film or media
          franchise. Its replies are generated automatically and do not represent the views of Lily
          Morningstar or any institution, and it cannot make bookings, commitments, or offers on
          anyone&rsquo;s behalf.
        </p>

        <h2>10. Academic Integrity</h2>
        <p>
          Educational applications and AI-assisted tools are intended to support learning,
          productivity, instructional development, and professional growth.
        </p>
        <p>
          Users are responsible for ensuring that their use of the Services complies with
          applicable:
        </p>
        <ul>
          <li>Academic integrity requirements.</li>
          <li>Course and instructor policies.</li>
          <li>Institutional policies.</li>
          <li>Research ethics standards.</li>
          <li>Copyright and attribution requirements.</li>
          <li>AI use and disclosure requirements.</li>
        </ul>
        <p>
          The availability of an educational or AI-powered tool does not constitute authorization
          to use it for a particular academic assignment, examination, research activity, or
          institutional purpose.
        </p>
        <p>Users are responsible for obtaining appropriate authorization where required.</p>

        <h2>11. Intellectual Property</h2>
        <h3>11.1. Website Content</h3>
        <p>
          Unless otherwise indicated, original content, application designs, software,
          instructional materials, graphics, branding, and other materials created by Lily
          Morningstar and published through lilmnstr.com are protected by applicable intellectual
          property laws.
        </p>
        <p>
          Users may access and use publicly available materials for lawful personal, educational,
          and professional development purposes.
        </p>
        <p>
          Unless expressly permitted by an applicable license, written authorization, or applicable
          law, users may not:
        </p>
        <ul>
          <li>Sell or commercially redistribute protected materials.</li>
          <li>Claim ownership or authorship of materials created by others.</li>
          <li>Remove copyright or attribution notices.</li>
          <li>Reproduce or distribute proprietary application source code.</li>
          <li>Misrepresent the origin or ownership of website content.</li>
        </ul>
        <p>
          Nothing in these Terms restricts rights granted under applicable copyright exceptions,
          open-source licenses, or Creative Commons licenses.
        </p>
        <h3>11.2. User-Submitted Content</h3>
        <p>
          Users retain any intellectual property rights they hold in materials they submit through
          the Services.
        </p>
        <p>
          By submitting content, users grant the website operator limited permission to process and
          transmit that content as reasonably necessary to provide the requested functionality.
        </p>
        <p>
          This permission does not transfer ownership of user-submitted materials to the website
          operator.
        </p>
        <p>
          Users are responsible for ensuring that they have the necessary rights and permissions to
          submit and process such materials.
        </p>
        <h3>11.3. AI-Generated Content</h3>
        <p>
          Users may use outputs generated through AI-enabled Services to the extent permitted by
          applicable law and the relevant third-party provider&rsquo;s terms.
        </p>
        <p>
          The website operator does not guarantee that AI-generated content is original,
          copyrightable, unique, or free from third-party intellectual property claims.
        </p>
        <h3>11.4. Third-Party Materials</h3>
        <p>
          Third-party trademarks, software, publications, educational materials, and other
          resources remain the property of their respective owners and are subject to their
          applicable licenses and terms.
        </p>

        <h2>12. Privacy and Data Handling</h2>
        <p>
          The collection, processing, retention, and disclosure of personal information are
          governed by the <WinRef winKey="privacy">Privacy Policy</WinRef>.
        </p>
        <p>Lilmnstr.com follows a data-minimization approach.</p>
        <p>
          Educational web applications do not independently maintain permanent records of
          user-submitted personal information. The appointment scheduling application retains names
          and contact information necessary for scheduling and communication.
        </p>
        <p>
          Third-party providers may process and retain information according to their respective
          policies and contractual terms.
        </p>
        <p>
          Users are responsible for downloading or otherwise preserving any application-generated
          materials they wish to retain.
        </p>

        <h2>13. Third-Party Services</h2>
        <p>Lilmnstr.com relies on third-party services to provide certain functionality.</p>
        <p>These providers include:</p>
        <ul>
          <li>
            <b>Google:</b> User authentication and identity verification.
          </li>
          <li>
            <b>Cloudflare:</b> Website hosting, infrastructure, performance, and security.
          </li>
          <li>
            <b>Anthropic:</b> Artificial intelligence functionality through the Claude API.
          </li>
        </ul>
        <p>Additional third-party services may be integrated as functionality evolves.</p>
        <p>
          Third-party services are governed by their respective terms of service, privacy policies,
          and usage restrictions.
        </p>
        <p>
          The website operator does not control and cannot guarantee the availability, accuracy,
          security, or continued operation of independently operated third-party services.
        </p>

        <h2>14. Experimental and Beta Applications</h2>
        <p>
          Certain applications, features, and educational tools may be provided as experimental,
          prototype, demonstration, or beta services.
        </p>
        <p>Such Services may:</p>
        <ul>
          <li>Contain software defects or incomplete functionality.</li>
          <li>Produce unexpected or inaccurate results.</li>
          <li>Experience interruptions or performance limitations.</li>
          <li>Change without advance notice.</li>
          <li>Be discontinued.</li>
          <li>Be unsuitable for production, mission-critical, or sensitive institutional use.</li>
        </ul>
        <p>
          Users should independently evaluate the suitability of these applications before relying
          on them for academic, professional, or operational purposes.
        </p>

        <h2>15. Service Availability and Modifications</h2>
        <p>
          The website operator makes reasonable efforts to maintain the availability of the
          Services but does not guarantee uninterrupted or error-free operation.
        </p>
        <p>
          Services may become unavailable due to maintenance, technical failures, third-party
          service interruptions, security incidents, or circumstances outside the website
          operator&rsquo;s reasonable control.
        </p>
        <p>
          The website operator reserves the right to modify, suspend, restrict, or discontinue
          Services as reasonably necessary.
        </p>
        <p>
          No guarantee is made regarding the permanent availability of any particular application,
          resource, feature, or integration.
        </p>

        <h2>16. Disclaimer of Warranties</h2>
        <p>
          To the fullest extent permitted by applicable law, the Services are provided on an{' '}
          <b>&ldquo;AS IS&rdquo;</b> and <b>&ldquo;AS AVAILABLE&rdquo;</b> basis.
        </p>
        <p>The website operator makes no express or implied warranties regarding:</p>
        <ul>
          <li>Accuracy or completeness of information.</li>
          <li>Reliability of educational materials.</li>
          <li>Accuracy of AI-generated content.</li>
          <li>Availability or uninterrupted operation.</li>
          <li>Compatibility with particular systems or environments.</li>
          <li>Fitness for a particular purpose.</li>
          <li>Non-infringement of third-party rights.</li>
          <li>Absence of errors or technical defects.</li>
        </ul>
        <p>
          Users are responsible for independently evaluating information and determining whether
          the Services are appropriate for their intended purposes.
        </p>
        <p>
          Nothing in these Terms excludes warranties or protections that cannot lawfully be
          excluded.
        </p>

        <h2>17. Limitation of Liability</h2>
        <p>
          To the fullest extent permitted by applicable law, Lily Morningstar shall not be liable
          for indirect, incidental, special, consequential, or punitive damages arising from or
          related to:
        </p>
        <ul>
          <li>Use of or inability to use the Services.</li>
          <li>Errors or omissions in educational resources.</li>
          <li>Reliance on AI-generated content.</li>
          <li>Loss of user-submitted or generated materials.</li>
          <li>Third-party service interruptions or failures.</li>
          <li>Unauthorized or improper use of educational tools.</li>
          <li>Decisions made based on information obtained through the Services.</li>
        </ul>
        <p>
          Nothing in these Terms excludes or limits liability where such exclusion or limitation is
          prohibited by applicable law.
        </p>

        <h2>18. Suspension and Termination</h2>
        <p>
          The website operator reserves the right to restrict, suspend, or terminate access to the
          Services when reasonably necessary, including when a user:
        </p>
        <ul>
          <li>Violates these Terms.</li>
          <li>Engages in unlawful or harmful activities.</li>
          <li>Attempts unauthorized access.</li>
          <li>Misuses authentication or AI services.</li>
          <li>Creates security or operational risks.</li>
          <li>Interferes with the rights or safety of other users.</li>
        </ul>
        <p>
          Users may discontinue using the Services at any time and may revoke third-party
          authentication permissions through their respective account settings.
        </p>

        <h2>19. Governing Law</h2>
        <p>
          These Terms shall be governed by the applicable laws of the State of Nevada and the United
          States of America, without limiting any mandatory legal protections available to users
          under applicable law.
        </p>
        <p>
          Users are encouraged to contact the website operator to seek an informal resolution of
          concerns or disputes before pursuing formal legal remedies.
        </p>

        <h2>20. Severability</h2>
        <p>
          If any provision of these Terms is determined to be invalid, unlawful, or unenforceable,
          the remaining provisions shall continue in effect to the extent permitted by applicable
          law.
        </p>

        <h2>21. Changes to These Terms</h2>
        <p>
          These Terms may be updated periodically to reflect changes in website functionality,
          application features, third-party services, operational practices, or legal requirements.
        </p>
        <p>
          Updated Terms will be published on lilmnstr.com with a revised effective or last-updated
          date.
        </p>
        <p>
          Where required by applicable law, users will receive appropriate notice of material
          changes and may be asked to accept the revised Terms.
        </p>

        <h2>22. Contact Information</h2>
        <p>
          For questions, concerns, permissions, technical issues, or inquiries regarding these
          Terms of Service, please contact:
        </p>
        <p>
          <b>Lily Morningstar</b>
          <br />
          Owner and Operator of Lilmnstr.com
        </p>
        <p>
          <b>Email:</b> {mail}
          <br />
          <b>Website:</b> <a href="https://lilmnstr.com">https://lilmnstr.com</a>
        </p>

        <LegalFooter copyright="© 2026 Lily Morningstar. All rights reserved, except where otherwise indicated." />
      </div>
    </Window>
  );
}
