import { useEffect } from "react";

const useAutoLogout = (
  isAuthenticated,
  logoutFn,
  inactivityTimeout = 2 * 24 * 60 * 60 * 1000,
) => {
  useEffect(() => {
    if (!isAuthenticated) return;

    let inactivityTimer;

    const resetInactivityTimer = () => {
      clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => {
        logoutFn();
      }, inactivityTimeout);
    };

    const activityEvents = [
      "mousemove",
      "keydown",
      "click",
      "scroll",
      "touchstart",
    ];

    activityEvents.forEach((event) =>
      window.addEventListener(event, resetInactivityTimer),
    );

    resetInactivityTimer();

    return () => {
      clearTimeout(inactivityTimer);
      activityEvents.forEach((event) =>
        window.removeEventListener(event, resetInactivityTimer),
      );
    };
  }, [isAuthenticated, logoutFn, inactivityTimeout]);
};

export default useAutoLogout;
