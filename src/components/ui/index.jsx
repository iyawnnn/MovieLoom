import { forwardRef } from "react";
import "./ui.css"; 

// Card Component
export const Card = forwardRef(({ className = "", ...props }, ref) => (
  <div ref={ref} className={`card ${className}`} {...props} />
));

export const CardHeader = forwardRef(({ className = "", ...props }, ref) => (
  <div ref={ref} className={`card-header ${className}`} {...props} />
));

export const CardTitle = forwardRef(({ className = "", ...props }, ref) => (
  <h3 ref={ref} className={`card-title ${className}`} {...props} />
));

export const CardContent = forwardRef(({ className = "", ...props }, ref) => (
  <div ref={ref} className={`card-content ${className}`} {...props} />
));

// Button Component
export const Button = forwardRef(
  (
    { className = "", variant = "default", size = "default", ...props },
    ref
  ) => (
    <button
      className={`btn ${variant} ${size} ${className}`}
      ref={ref}
      {...props}
    />
  )
);

// Input Component
export const Input = forwardRef(
  ({ className = "", type = "text", ...props }, ref) => (
    <input type={type} className={`input ${className}`} ref={ref} {...props} />
  )
);

// Badge Component
export const Badge = ({ className = "", variant = "default", ...props }) => (
  <div className={`badge ${variant} ${className}`} {...props} />
);