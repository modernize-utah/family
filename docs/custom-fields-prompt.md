We want to plan the following feature:

1. Each family member should be able to create/edit custom fields attached to their profiles. When creating a custom field, the user will select the label and value for the field and set the field as public, immediate family, extended family, or private. They should also be able to set the field as secret or not (secret values are securely encrypted in the DB and hidden on the frontend from the user (password field style obfuscation) unless the user clicks a show icon which then requires the user to use their password or a passcode (a new field the user can setup on their settings page that is a 6 digit pin)). Once a successful value has been unlocked, the user can freely see it for a set period of time without needing to re-enter their password or passcode.
   a. examples include: Favorite Movie (Public, not secret), SSN (immediate family, secret), Locker Code (private, secret)
   b. The use case for these custom fields is that they serve the need for securely sharing information with other family members. This can be useful for remembering useful information.
   c. Security is paramount for this feature and as such takes precedence for this feature. Precautions need to be taken to protect private information and only make it shareable to the right people.
   d. Custom fields set as secret can never be public
   e. Custom fields set as secret and as immediate or extended family require the user to use their code to see. When accessed, the owner needs to be emailed that their secret was accessed and who accessed it.
   f. MCP tool calls that must always return tokenized responses for any custom field. The tokens can be used to retrieve the actual value if the user has access to the value and interpolate the value into the end return. Secret values shall NEVER BE INGESTED INTO AN AGENT OR LLM (future features will have access to AI agents)

2. Parents should be able to add custom fields that all children will inherit and be able to fill in their values for themselves and have the same rules as other custom fields.
