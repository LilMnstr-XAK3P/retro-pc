import { Window } from './Window';
import { Ext, LegalEmail, LegalFooter } from './legal';

/**
 * Privacy Policy window (/privacy). This URL is also the policy link for the
 * Google OAuth consent screen, so keep the path stable.
 */
export function PrivacyWindow() {
  const mail = <LegalEmail />;
  return (
    <Window
      winKey="privacy"
      seoTitle="Privacy Policy"
      seoDescription="How lilmnstr.com and its apps collect, use, retain and protect personal information."
    >
      <div className="winbody body legal">
        <h1 className="px">Privacy Policy</h1>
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
          <dt>Privacy Contact</dt>
          <dd>{mail}</dd>
        </dl>

        <h2>1. Introduction</h2>
        <p>
          Lilmnstr.com is a personal website owned and operated by Lily Morningstar. The website
          provides access to appointment scheduling, educational resources, web-based applications,
          and related services.
        </p>
        <p>
          Respecting user privacy and minimizing the collection of personal information are
          fundamental principles of this website and its associated applications. Personal
          information is collected only as necessary to provide requested services, facilitate
          communication, and support application functionality.
        </p>
        <p>
          This Privacy Policy explains how information is collected, accessed, processed, retained,
          and disclosed when you use lilmnstr.com and its associated applications.
        </p>

        <h2>2. Information We Collect</h2>
        <h3>2.1. Personal Information</h3>
        <p>The website and its associated applications may collect the following personal information:</p>
        <ul>
          <li>Name</li>
          <li>Email address</li>
        </ul>
        <p>
          This information may be provided voluntarily when you schedule an appointment, initiate
          communication, or authenticate through a supported third-party authentication service.
        </p>
        <h3>2.2. Technical Information</h3>
        <p>
          Third-party infrastructure and authentication providers may automatically process certain
          technical information, including:
        </p>
        <ul>
          <li>IP addresses</li>
          <li>Browser and device information</li>
          <li>Authentication and session information</li>
          <li>Website access and security logs</li>
          <li>Cookies or similar technologies necessary for website functionality</li>
        </ul>
        <p>
          Such information may be processed to maintain website availability, security,
          authentication, and performance.
        </p>

        <h2>3. How We Use Your Information</h2>
        <p>
          Personal information is used solely for legitimate purposes associated with the website
          and its services, including:
        </p>
        <ul>
          <li>Scheduling and managing appointments.</li>
          <li>Communicating with users regarding appointments and inquiries.</li>
          <li>Providing access to educational applications and resources.</li>
          <li>Authenticating users when required.</li>
          <li>Maintaining website functionality and security.</li>
          <li>Preventing unauthorized access, misuse, and abuse.</li>
          <li>Responding to privacy-related requests and applicable legal obligations.</li>
        </ul>
        <p>Personal information is not sold, rented, or used for targeted advertising.</p>

        <h2>4. Data Storage and Retention</h2>
        <h3>4.1. Web Applications</h3>
        <p>
          Educational and other web applications hosted through lilmnstr.com do not independently
          maintain permanent records of user-submitted personal information.
        </p>
        <p>
          Information necessary to perform requested application functions may be processed
          temporarily during an active session.
        </p>
        <h3>4.2. Appointment Scheduling</h3>
        <p>
          The appointment scheduling application retains only the user's name and contact
          information necessary to facilitate appointment-related communication.
        </p>
        <p>
          This information is retained for legitimate communication and scheduling purposes and is
          not used for unrelated commercial or marketing activities.
        </p>
        <p>Users may request the removal of their retained personal information by contacting {mail}.</p>
        <h3>4.3. Third-Party Data Retention</h3>
        <p>
          Third-party service providers may maintain technical, authentication, security, or
          application-processing records according to their respective privacy policies,
          contractual obligations, and retention practices.
        </p>
        <p>
          The absence of permanent data storage within lilmnstr.com applications does not
          necessarily mean that third-party providers do not retain information.
        </p>

        <h2>5. Third-Party Services</h2>
        <p>
          Lilmnstr.com uses selected third-party services to support website hosting,
          authentication, security, and application functionality.
        </p>
        <h3>5.1. Google Authentication</h3>
        <p>Certain applications may use Google OAuth or Google Sign-In to authenticate users.</p>
        <p>
          When a user chooses to authenticate through Google, the application may access basic
          account information, including the user's name and email address, as authorized through
          the Google consent process.
        </p>
        <p>
          Google user information is used only to provide authentication and authorized application
          functionality.
        </p>
        <p>
          Google user information obtained for authentication is not sold, used for targeted
          advertising, or intentionally provided to artificial intelligence services for model
          training.
        </p>
        <p>Users may revoke application access through their Google Account settings at any time.</p>
        <p>Additional information:</p>
        <ul>
          <li>
            <Ext href="https://policies.google.com/privacy">Google Privacy Policy</Ext>
          </li>
          <li>
            <Ext href="https://developers.google.com/terms/api-services-user-data-policy">
              Google API Services User Data Policy
            </Ext>
          </li>
          <li>
            <Ext href="https://myaccount.google.com/connections">Manage Google Account Connections</Ext>
          </li>
        </ul>
        <h3>5.2. Cloudflare</h3>
        <p>
          Lilmnstr.com uses Cloudflare for website hosting, infrastructure, content delivery,
          performance, and security.
        </p>
        <p>
          Cloudflare may process technical information necessary to provide these services,
          including IP addresses, browser information, network requests, security events, and
          associated technical logs.
        </p>
        <p>Additional information:</p>
        <ul>
          <li>
            <Ext href="https://www.cloudflare.com/privacypolicy/">Cloudflare Privacy Policy</Ext>
          </li>
        </ul>
        <h3>5.3. Anthropic — Claude API</h3>
        <p>
          Certain educational applications may use Anthropic's Claude API to provide artificial
          intelligence-assisted functionality.
        </p>
        <p>
          When users interact with AI-enabled features, information submitted for processing may be
          transmitted to Anthropic to generate responses or perform requested functions.
        </p>
        <p>
          Lilmnstr.com does not independently maintain permanent records of AI interactions within
          its educational web applications. However, Anthropic may process and retain submitted
          information in accordance with its applicable commercial terms, privacy policies, and data
          retention practices.
        </p>
        <p>
          Users should not submit sensitive, confidential, proprietary, or personally identifiable
          information through AI-enabled features unless explicitly required and appropriately
          authorized.
        </p>
        <p>Additional information:</p>
        <ul>
          <li>
            <Ext href="https://www.anthropic.com/legal/privacy">Anthropic Privacy Policy</Ext>
          </li>
          <li>
            <Ext href="https://www.anthropic.com/legal/commercial-terms">
              Anthropic Commercial Terms of Service
            </Ext>
          </li>
          <li>
            <Ext href="https://privacy.anthropic.com/">Anthropic Privacy Center</Ext>
          </li>
        </ul>
        <h3>5.4. Cloudflare Workers AI — Skynet Chatbot</h3>
        <p>
          The website's chatbot (&ldquo;Skynet,&rdquo; opened from Help → Summon Skynet) generates
          replies with an open-weight artificial intelligence model run on Cloudflare Workers AI.
        </p>
        <p>
          When a user sends a message, that message and the recent conversation shown in the chat
          window are transmitted to Cloudflare for processing so a reply can be generated. Lilmnstr.com
          does not save chatbot conversations on its servers. The conversation is kept only in the
          user's own browser tab (session storage) until the tab is closed or the user selects
          &ldquo;wipe memory.&rdquo; To limit abuse, the user's IP address may be held briefly in
          memory to enforce rate limits; it is not logged or stored by lilmnstr.com.
        </p>
        <p>
          Cloudflare may process this information, along with associated technical data, under its own
          privacy policy and data processing terms.
        </p>
        <p>
          The chatbot is intentionally sarcastic and is provided for entertainment and general
          information about this website. Its replies are AI-generated and may be inaccurate. Users
          should not submit sensitive, confidential, or personally identifiable information to the
          chatbot.
        </p>
        <p>Additional information:</p>
        <ul>
          <li>
            <Ext href="https://www.cloudflare.com/privacypolicy/">Cloudflare Privacy Policy</Ext>
          </li>
          <li>
            <Ext href="https://developers.cloudflare.com/workers-ai/platform/data-usage/">
              Cloudflare Workers AI Data Usage
            </Ext>
          </li>
        </ul>

        <h2>6. Information Sharing and Disclosure</h2>
        <p>Personal information is not sold or rented to third parties.</p>
        <p>Information may be disclosed only when reasonably necessary to:</p>
        <ul>
          <li>Provide services requested by the user.</li>
          <li>Support authentication, hosting, security, or application functionality.</li>
          <li>Comply with applicable laws, regulations, or lawful legal requests.</li>
          <li>Investigate security incidents, unauthorized access, fraud, or misuse.</li>
          <li>Protect the rights, privacy, safety, or security of users and the website operator.</li>
        </ul>
        <p>
          Third-party service providers may process information as necessary to perform their
          respective services.
        </p>

        <h2>7. Cookies and Tracking Technologies</h2>
        <p>
          Lilmnstr.com and its third-party service providers may use cookies, session identifiers,
          and similar technologies to support:
        </p>
        <ul>
          <li>Website functionality.</li>
          <li>User authentication.</li>
          <li>Session management.</li>
          <li>Security and abuse prevention.</li>
          <li>Website performance and availability.</li>
        </ul>
        <p>
          Third-party providers may collect technical information through their services,
          potentially across different websites or online services, subject to their respective
          privacy policies.
        </p>
        <p>
          Users may manage or disable cookies through their browser settings. However, disabling
          certain cookies may affect authentication or application functionality.
        </p>

        <h2>8. Data Security</h2>
        <p>
          Lilmnstr.com is designed around the principles of data minimization, limited retention,
          and protection against unauthorized access.
        </p>
        <p>
          Reasonable technical and administrative measures are used to protect information processed
          through the website and its associated applications.
        </p>
        <p>
          However, no method of electronic transmission, processing, or storage can be guaranteed to
          be completely secure.
        </p>
        <p>
          Users are encouraged to avoid submitting sensitive information unless necessary and to
          maintain appropriate security practices when accessing online services.
        </p>

        <h2>9. Educational Resources and Student Privacy</h2>
        <p>
          Lilmnstr.com provides educational resources and applications intended to support teaching,
          learning, professional development, and academic activities.
        </p>
        <p>
          These applications are not intended to serve as official student information systems or
          repositories for protected educational records.
        </p>
        <p>Users should not upload or submit:</p>
        <ul>
          <li>Confidential student records.</li>
          <li>Student identification numbers.</li>
          <li>Official academic or grading records.</li>
          <li>
            Information protected under the Family Educational Rights and Privacy Act (FERPA).
          </li>
          <li>Confidential institutional information.</li>
          <li>Other sensitive or legally protected personal information.</li>
        </ul>
        <p>
          Educators and institutional users are responsible for ensuring that their use of the
          website and its associated applications complies with applicable institutional policies
          and educational privacy requirements.
        </p>

        <h2>10. Children's Privacy</h2>
        <p>
          Lilmnstr.com provides resources for a general audience and is not specifically directed
          toward children under the age of 13.
        </p>
        <p>The website does not knowingly collect personal information from children under 13.</p>
        <p>
          If a parent or legal guardian believes that a child has provided personal information
          through the website, they may contact {mail} to request its removal.
        </p>

        <h2>11. Your Privacy Rights</h2>
        <p>
          Depending on applicable laws and individual circumstances, users may have the right to:
        </p>
        <ul>
          <li>Request access to retained personal information.</li>
          <li>Request correction of inaccurate personal information.</li>
          <li>Request deletion of retained personal information.</li>
          <li>Request information about how personal information is processed.</li>
          <li>Withdraw previously granted authentication permissions.</li>
          <li>Request that personal information not be sold.</li>
          <li>Submit questions or concerns regarding privacy practices.</li>
        </ul>
        <p>Privacy-related requests may be submitted to {mail}.</p>
        <p>
          Reasonable identity verification may be required before fulfilling requests involving
          personal information. Requests will be handled in accordance with applicable legal
          requirements.
        </p>
        <p>
          Users who authenticate through Google may also manage or revoke application permissions
          directly through their Google Account settings.
        </p>

        <h2>12. International Data Processing</h2>
        <p>
          Lilmnstr.com uses third-party infrastructure and application service providers that may
          process information in the United States or other jurisdictions.
        </p>
        <p>
          Information processed by these providers may be subject to the privacy laws and legal
          requirements of the jurisdictions in which processing occurs.
        </p>

        <h2>13. External Websites and Resources</h2>
        <p>
          Lilmnstr.com may contain links to external websites, educational platforms, publications,
          and third-party resources.
        </p>
        <p>
          This Privacy Policy does not govern the privacy practices of external websites or services
          that are independently operated.
        </p>
        <p>
          Users are encouraged to review the privacy policies of external services before providing
          personal information.
        </p>

        <h2>14. Changes to This Privacy Policy</h2>
        <p>
          This Privacy Policy may be updated periodically to reflect changes in website
          functionality, application features, third-party services, or applicable legal
          requirements.
        </p>
        <p>
          Updated versions will be published on lilmnstr.com with a revised effective or
          last-updated date.
        </p>
        <p>
          Where required, material changes affecting the processing of personal information will be
          communicated through appropriate notices or additional consent mechanisms.
        </p>

        <h2>15. Contact Information</h2>
        <p>
          For questions, concerns, privacy-related requests, or requests to access, correct, or
          delete retained personal information, please contact:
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

        <hr />
        <p className="legalfoot">
          <i>
            Lilmnstr.com is committed to respecting user privacy, minimizing unnecessary data
            collection, and providing responsible access to educational and professional resources.
          </i>
        </p>
        <hr />
        <LegalFooter />
      </div>
    </Window>
  );
}
