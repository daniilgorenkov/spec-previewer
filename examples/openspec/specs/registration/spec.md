# Registration

## Purpose

Allow new users to create an account.

## Requirements

### Requirement: Create account

The system SHALL create an account when valid registration data is submitted.

The system SHALL NOT create a second account with an existing email address.

Users MAY register using an email address.

#### Scenario: Successful registration

- **GIVEN** an unused email address and valid password
- **WHEN** the user submits the registration form
- **THEN** the system creates an account

#### Scenario: Duplicate email

- **GIVEN** an existing account with the submitted email
- **WHEN** the user submits the registration form
- **THEN** the system rejects the request

### Requirement: Validate password

The system MUST reject passwords shorter than eight characters.

#### Scenario: Invalid password

- **GIVEN** a password shorter than eight characters
- **WHEN** the user submits the registration form
- **THEN** the system returns a validation error
