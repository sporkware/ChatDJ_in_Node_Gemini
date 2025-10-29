# Deploying PromptDJ on AWS EC2 with Apache2

This guide provides step-by-step instructions for deploying the PromptDJ application on an Ubuntu server running on an Amazon Web Services (AWS) EC2 instance where **Apache2 is already installed and running**. This setup uses your existing Apache server as a reverse proxy and PM2 as a process manager to ensure the application is robust and runs continuously.

## Prerequisites

- An AWS account.
- An existing EC2 instance running Ubuntu with Apache2 installed and configured.
- A registered domain name pointing to your EC2 instance (e.g., `sporkserv.ooguy.com`).
- A Gemini API Key from [Google AI Studio](https://aistudio.google.com/app/apikey).

---

## Step 1: Connect to Your Instance

Connect to your EC2 instance using SSH.
```bash
ssh -i "your-key-name.pem" ubuntu@<your-public-ipv4-address>
```

---

## Step 2: Install Server Dependencies

Once connected, run the following commands.

1.  **Update the Package Manager:**
    ```bash
    sudo apt update && sudo apt upgrade -y
    ```

2.  **Install Node.js using NVM (Node Version Manager):**
    If you don't have Node.js or NVM installed, follow these steps.
    ```bash
    # Install curl to download nvm
    sudo apt install curl -y

    # Download and run the nvm installation script
    curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash

    # Activate nvm (you may need to close and reopen your terminal)
    export NVM_DIR="$HOME/.nvm"
    [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
    [ -s "$NVM_DIR/bash_completion" ] && \. "$NVM_DIR/bash_completion"

    # Install the latest Long-Term Support (LTS) version of Node.js
    nvm install --lts
    ```

3.  **Install PM2 Process Manager:**
    PM2 will keep your app running in the background and automatically restart it if it crashes.
    ```bash
    npm install pm2 -g
    ```

4.  **Enable Apache2 Proxy Modules:**
    These modules are required for Apache to act as a reverse proxy for both HTTP and WebSocket traffic.
    ```bash
    sudo a2enmod proxy proxy_http proxy_wstunnel rewrite
    sudo systemctl restart apache2
    ```

---

## Step 3: Deploy the Application

1.  **Install Git (if not already installed):**
    ```bash
    sudo apt install git -y
    ```

2.  **Clone Your Project:**
    Clone the repository containing your PromptDJ application code into a suitable directory (e.g., `/var/www/` or your home directory `~`).
    ```bash
    # Example:
    # cd /var/www
    # sudo git clone https://github.com/your-username/promptdj.git
    # sudo chown -R ubuntu:ubuntu promptdj
    # cd promptdj
    ```
    **Important:** Make sure you `cd` into the newly created project directory before proceeding. All subsequent commands must be run from inside this directory (the one containing `package.json`).

3.  **Install Application Dependencies:**
    This command reads the `package.json` file and installs all the required libraries (like Express) into a `node_modules` directory.
    ```bash
    npm install
    ```

---

## Step 4: Start the Application with PM2

1.  **Create a `.env` file for your environment variables:**
    Copy the example file to a new `.env` file.
    ```bash
    cp .env.example .env
    ```

2.  **Add your API key to the `.env` file:**
    Open the file with a text editor like `nano` and add your key.
    ```bash
    nano .env
    ```
    Edit the file to look like this, replacing `your_gemini_api_key` with your actual key:
    ```
    GEMINI_API_KEY="your_gemini_api_key"
    ```
    Save the file and exit (`Ctrl+X`, then `Y`, then `Enter`).

3.  **Start the Server:**
    This command tells PM2 to use `npm` to run the `start` script defined in your `package.json`. The server will automatically load the `GEMINI_API_KEY` from the `.env` file.
    ```bash
    pm2 start npm --name "promptdj" -- start
    ```

4.  **Verify the App is Running:**
    ```bash
    pm2 list
    ```
    You should see `promptdj` in the list with a status of `online`. If it shows `errored` or is stuck in a restart loop, proceed to the **Troubleshooting** section.

3.  **Enable PM2 on Startup:**
    This ensures that if your server reboots, PM2 will automatically restart your application.
    ```bash
    pm2 startup
    ```
    Follow the on-screen instructions (it will give you a command to copy and paste).

---

## Step 5: Configure Apache2 as a Reverse Proxy

Apache2 will listen for public web traffic and forward it to your application running on port 3000. We'll use a subdomain for this (e.g., `promptdj.sporkserv.ooguy.com`). **Make sure you have created a DNS 'A' record for your subdomain pointing to your server's IP address.**

1.  **Create an Apache Configuration File:**
    ```bash
    sudo nano /etc/apache2/sites-available/promptdj.conf
    ```

2.  **Paste the Following Configuration:**
    This configuration is more robust and includes dedicated log files to make debugging easier. Replace `promptdj.sporkserv.ooguy.com` with your desired subdomain.

    ```apache
    <VirtualHost *:80>
        ServerName promptdj.sporkserv.ooguy.com

        # Custom logs for this site are essential for debugging
        ErrorLog ${APACHE_LOG_DIR}/promptdj_error.log
        CustomLog ${APACHE_LOG_DIR}/promptdj_access.log combined

        # WebSocket proxy configuration
        # The [P] flag tells Apache to proxy the request.
        # The [L] flag tells Apache to stop processing rules if this one matches.
        RewriteEngine On
        RewriteCond %{HTTP:Upgrade} websocket [NC]
        RewriteCond %{HTTP:Connection} upgrade [NC]
        RewriteRule "^/api/music/?$" "ws://127.0.0.1:3000/api/music" [P,L]

        # Standard HTTP reverse proxy
        ProxyRequests Off
        ProxyPreserveHost On
        ProxyPass / http://127.0.0.1:3000/
        ProxyPassReverse / http://127.0.0.1:3000/
        RequestHeader set X-Forwarded-Proto "http"
    </VirtualHost>
    ```
    Save the file and exit (`Ctrl+X`, then `Y`, then `Enter`).

3.  **Enable the Configuration:**
    ```bash
    sudo a2ensite promptdj.conf
    ```

4.  **Test and Restart Apache:**
    ```bash
    sudo apache2ctl configtest  # Should output: Syntax OK
    sudo systemctl restart apache2
    ```

Your application should now be accessible at `http://promptdj.sporkserv.ooguy.com`.

---

## Step 6: Secure with SSL using Let's Encrypt

This step enables `https://` and `wss://` (secure WebSockets).

1.  **Install Certbot (if not already installed):**
    Certbot is a tool that automates setting up SSL certificates.
    ```bash
    sudo apt install certbot python3-certbot-apache -y
    ```

2.  **Obtain and Install the Certificate:**
    Run Certbot. It will automatically detect your subdomain from the Apache configuration, obtain a certificate, and update your config file to use it.
    ```bash
    # Replace with your actual subdomain
    sudo certbot --apache -d promptdj.sporkserv.ooguy.com
    ```
    -   Follow the prompts to enter your email and agree to the terms of service.
    -   When asked about redirecting HTTP traffic to HTTPS, it's highly recommended to **choose the redirect option**. Certbot will handle this for you.

3.  **Verify Auto-Renewal:**
    Let's Encrypt certificates are valid for 90 days. Certbot automatically sets up a cron job to renew them. You can verify this with:
    ```bash
    sudo systemctl status certbot.timer
    ```

Your application is now fully deployed and accessible at `https://promptdj.sporkserv.ooguy.com`. The WebSocket connections will also be automatically secured over `wss://`.

---

## Step 7: Troubleshooting

If you see a "Service Unavailable" or "Bad Gateway" error, it means Apache cannot connect to your Node.js application. Follow these steps to diagnose the issue.

1.  **Check the PM2 Process Status:**
    First, see if your application is actually running.
    ```bash
    pm2 status
    ```
    Look at the `promptdj` process. If the status is `errored`, `stopped`, or the `restarts` count is high, your application is crashing.

2.  **Check the Application Logs:**
    This is the most important step. PM2 captures all console output from your app. The logs will now include output from the build step as well as the server.
    ```bash
    # View the last 100 lines of logs for your app
    pm2 logs promptdj
    ```
    Look for any error messages. Common errors include:
    -   `API_KEY environment variable is not set.`
    -   `Error [ERR_MODULE_NOT_FOUND]: Cannot find package...` (See step 5 below).
    -   Syntax errors or other code-related crashes in `server.js`.

3.  **Check if the App is Listening on the Port:**
    If PM2 says the app is `online`, confirm it's listening on port 3000.
    ```bash
    sudo netstat -tulnp | grep 3000
    ```
    You should see a line indicating a process (like `node`) is `LISTEN`ing on `127.0.0.1:3000` or `:::3000`. If you see nothing, the app is not running correctly despite what PM2 might say.

4.  **Check the Apache Error Logs:**
    The custom log file we created in Step 5 is the best place to look for proxy-related errors.
    ```bash
    # Tail the last 50 lines of the specific error log
    sudo tail -n 50 /var/log/apache2/promptdj_error.log
    ```
    Look for messages like `(111)Connection refused` or `proxy: error`, which confirm that Apache cannot reach `127.0.0.1:3000`. This points the problem back to the Node.js application itself.

5.  **Fixing `ERR_MODULE_NOT_FOUND` Errors:**
    If your `pm2 logs promptdj` output shows an error like `Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'express'`, it means the application's dependencies are not installed. This is the most common cause of the app failing to start.

    -   Navigate to your project directory (e.g., `cd /var/www/promptdj` or `cd /home/ubuntu/dj1`).
    -   Ensure the `package.json` file is present by running: `ls package.json`. If it's not there, you are in the wrong directory.
    -   Run the installation command: `npm install`.
    -   After the installation completes successfully, restart your application: `pm2 restart promptdj`.

6.  **Fixing `[ERROR] Could not resolve "lit"` Build Errors:**
    If the `pm2 logs promptdj` output shows an error from the build step like `[ERROR] Could not resolve "lit"`, it means a frontend dependency is missing from the server's `node_modules` directory. This usually happens if `package.json` was updated but `npm install` wasn't run again.

    -   Navigate to your project directory.
    -   Run `npm install` to download the missing packages.
    -   Restart the application: `pm2 restart promptdj`.
