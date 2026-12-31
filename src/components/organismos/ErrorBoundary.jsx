import React from 'react';
import styled from 'styled-components';
import { v } from '../../styles/variables'; // Importamos tus variables

const ErrorContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: ${({ $variant }) => ($variant === 'inline' ? 'auto' : '100vh')};
  min-height: ${({ $variant }) => ($variant === 'inline' ? '60vh' : '100vh')};
  // Usamos el fondo y texto del tema actual (Light/Dark)
  background-color: ${({ theme }) => theme.bgtotal};
  color: ${({ theme }) => theme.text};
  text-align: center;
  padding: 20px;
`;

const Title = styled.h1`
  font-size: 2rem;
  // Usamos el color de error definido en tus variables
  color: ${v.colorError}; 
  margin-bottom: 1rem;
`;

const Message = styled.p`
  font-size: 1.2rem;
  margin-bottom: 2rem;
  // Usamos el color de texto del tema con un poco de opacidad
  color: ${({ theme }) => theme.text};
  opacity: 0.7;
`;

const ButtonGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 12px;
`;

const Button = styled.button`
  padding: 10px 20px;
  // Usamos tu color principal o el color de éxito
  background-color: ${({ $secondary, theme }) => ($secondary ? theme.bgcards : v.colorPrincipal)};
  color: ${({ $secondary, theme }) => ($secondary ? theme.text : '#fff')};
  border: ${({ $secondary, theme }) => ($secondary ? `1px solid ${theme.bg4}` : 'none')};
  border-radius: ${v.borderRadius};
  cursor: pointer;
  font-size: 1rem;
  font-weight: 600;
  transition: all 0.2s ease-in-out;
  box-shadow: ${v.boxshadowGray};

  &:hover {
    filter: brightness(1.1);
    transform: translateY(-2px);
  }
`;

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  componentDidCatch(error, errorInfo) {
    console.error("Uncaught error:", error, errorInfo);
    // Aquí podrías enviar el error a un servicio como Sentry
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/'; // Redirige al inicio para intentar recuperar
  };

  render() {
    if (this.state.hasError) {
      const variant = this.props.variant === 'inline' ? 'inline' : 'fullscreen';
      return (
        <ErrorContainer $variant={variant}>
          <Title>¡Ups! Algo salió mal.</Title>
          <Message>
            Ocurrió un error inesperado. Hemos notificado al equipo técnico.
          </Message>
          <ButtonGroup>
            {variant === 'inline' && (
              <Button type="button" onClick={this.handleRetry}>
                Reintentar vista
              </Button>
            )}
            <Button type="button" $secondary={variant === 'inline'} onClick={this.handleReset}>
              Volver al Inicio
            </Button>
          </ButtonGroup>
        </ErrorContainer>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;