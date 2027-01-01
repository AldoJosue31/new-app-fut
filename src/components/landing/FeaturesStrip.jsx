import styled from "styled-components";
import { RiCheckLine } from "react-icons/ri";
import { landingCopy } from "../../views/landing/copy";
import {
  BracketRulesIcon,
  CedulaScanIcon,
  DelegateQrIcon,
  SponsorExportIcon,
} from "./LandingIcons.jsx";

const FEATURE_ICONS = {
  scan: CedulaScanIcon,
  sponsors: SponsorExportIcon,
  delegates: DelegateQrIcon,
  rules: BracketRulesIcon,
};

export default function FeaturesStrip() {
  const { features } = landingCopy;

  return (
    <Section id="producto" aria-labelledby="features-heading">
      <div className="lp-container">
        <h2 id="features-heading" className="lp-h2">{features.title}</h2>
        <Grid>
          {features.items.map((item) => {
            const Icon = FEATURE_ICONS[item.icon] || BracketRulesIcon;
            return (
              <FeatureCard key={item.icon} className="lp-icon-host">
                <div className="card-head">
                  <span className="feature-glyph" aria-hidden="true">
                    <Icon size={48} />
                  </span>
                  <h3>{item.title}</h3>
                </div>
                <p>{item.text}</p>
                <ul>
                  {item.details.map((detail) => (
                    <li key={detail}>
                      <RiCheckLine size={17} aria-hidden="true" />
                      <span>{detail}</span>
                    </li>
                  ))}
                </ul>
              </FeatureCard>
            );
          })}
        </Grid>
      </div>
    </Section>
  );
}

const Section = styled.section`
  padding-block: var(--lp-section-space);
  background: var(--lp-surface);
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: clamp(16px, 2.4vw, 24px);
  margin-top: clamp(24px, 3.5vw, 44px);

  @media (max-width: 760px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const FeatureCard = styled.article`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: clamp(20px, 2.8vw, 30px);
  border-radius: 16px;
  border: 1px solid var(--lp-border);
  background: var(--lp-bg);
  color: var(--lp-text);
  transition: border-color 180ms ease, box-shadow 200ms var(--lp-ease);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: color-mix(in srgb, var(--lp-accent) 42%, var(--lp-border));
      box-shadow: 0 14px 32px -20px rgb(23 73 124 / 24%);
    }
  }

  .card-head {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .feature-glyph {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    color: var(--lp-accent);
    transition: transform 180ms var(--lp-ease);
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover .feature-glyph {
      transform: translateY(-2px);
    }
  }

  h3 {
    margin: 0;
    font-size: clamp(18px, 1.5vw, 21px);
    font-weight: 600;
    line-height: 1.28;
    letter-spacing: -0.02em;
  }

  p {
    margin: 0;
    color: var(--lp-text-muted);
    font-size: 15px;
    line-height: 1.6;
  }

  ul {
    display: grid;
    gap: 9px;
    list-style: none;
    margin: 2px 0 0;
    padding: 14px 0 0;
    border-top: 1px solid var(--lp-border);
  }

  li {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    font-size: 14px;
    line-height: 1.5;
    color: var(--lp-text);
  }

  li svg {
    flex: none;
    margin-top: 3px;
    color: var(--lp-accent);
  }
`;
