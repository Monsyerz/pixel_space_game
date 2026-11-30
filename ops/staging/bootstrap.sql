\set ON_ERROR_STOP on
\getenv migrate_password STAGING_MIGRATE_PASSWORD
\getenv app_password STAGING_APP_PASSWORD
SELECT format('CREATE ROLE pixel_migrate LOGIN PASSWORD %L', :'migrate_password') \gexec
SELECT format('CREATE ROLE pixel_app LOGIN PASSWORD %L', :'app_password') \gexec
ALTER DATABASE pixel OWNER TO pixel_migrate;
REVOKE ALL ON DATABASE pixel FROM PUBLIC;
GRANT CONNECT ON DATABASE pixel TO pixel_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CONNECT, TEMP ON DATABASE postgres, template1 FROM PUBLIC;
