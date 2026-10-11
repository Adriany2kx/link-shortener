# Link Shortener

Short links and their recorded redirect activity in one local portfolio workspace.

## Language

**Portfolio workspace**: The single-user local interface for creating, managing, and analysing short links without sign-in or account selection.

**Short link**: A local URL with a unique code identifying one fixed destination.

**Redirect**: A 302 response issued for an active link, whether or not the destination is reached.
_Avoid_: Destination visit, page view

**Active link**: A link that has not expired, been deleted, or been disabled.

**Expired link**: A link whose expiration instant has been reached; its history remains available.

**Deleted link**: A link removed from use while retaining its code and analytics.

**Daily unique-browser estimate**: The count of returning cookie identifiers observed for one link on one UTC date.
_Avoid_: Unique people, period-wide unique visitors

**Cookie coverage**: The proportion of recorded redirects containing a valid existing visitor cookie.

**Synthetic demo data**: Labelled artificial activity held separately from real workspace analytics.
