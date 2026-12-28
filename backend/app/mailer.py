"""Sends email through any SMTP account. Without one, the emails are shown in the backend window."""
import logging
import os
import smtplib
from email.message import EmailMessage

SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT") or 587)
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
MAIL_FROM = os.getenv("MAIL_FROM") or SMTP_USER
SITE_URL = (os.getenv("SITE_URL") or "http://localhost:5173").rstrip("/")  # for the links in emails

log = logging.getLogger("uvicorn.error")


def send(to: str, subject: str, body: str) -> None:
    """Runs in the background, so a failure is logged and never reaches the visitor."""
    if not SMTP_HOST:
        log.info("Email not sent, as SMTP_HOST is empty. To: %s | %s\n%s", to, subject, body)
        return
    try:
        message = EmailMessage()
        message["From"], message["To"], message["Subject"] = MAIL_FROM, to, " ".join(subject.split())
        message.set_content(body)
        connect = smtplib.SMTP_SSL if SMTP_PORT == 465 else smtplib.SMTP
        with connect(SMTP_HOST, SMTP_PORT, timeout=20) as server:
            if SMTP_USER:
                if SMTP_PORT != 465:
                    server.starttls()
                server.login(SMTP_USER, SMTP_PASSWORD)
            server.send_message(message)
    except Exception as err:
        log.error("Could not send an email (%s): %s", type(err).__name__, err)
