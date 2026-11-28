import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

/** Sign-up is part of the phone OTP / Google login now — old /register links land there. */
const Register: React.FC = () => {
  const location = useLocation();
  return <Navigate to="/login" replace state={location.state} />;
};

export default Register;
